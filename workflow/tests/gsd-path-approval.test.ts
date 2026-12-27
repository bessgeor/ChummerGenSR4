import { deepEqual, equal, match } from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { approvalGap, goalFingerprint } from "../src/engine/goal-approval.js";
import { readTasks } from "../src/engine/engine-files.js";
import { after, build, first } from "./gsd-path-build.js";
import { fixtureGoal } from "./goal-fixtures.js";

const intentFile = ".project/intent/INTENT.md";
const decisionsFile = ".project/research/SYNTHESIS.md";
const own = `workflow/goals/${fixtureGoal.name}.json`;

/** A folder with a goal, its intent and its decisions, which a person approved. */
function approvedGoal() {
  const root = mkdtempSync(join(tmpdir(), "goal-approval-"));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const keep = (goal: object) => write(own, `${JSON.stringify(goal, null, 2)}\n`);
  write(intentFile, "# Intent\n\nOne thing.\n");
  write(decisionsFile, "# Synthesis\n\nThis way.\n");
  keep(fixtureGoal);
  const fingerprint = goalFingerprint(root, root, fixtureGoal.name);
  const goal = { ...fixtureGoal, approved: { date: "2026-12-27", pullRequest: 1, fingerprint } };
  keep(goal);
  return { goal, write, keep, gap: () => approvalGap(root, root, fixtureGoal.name) };
}

test("an approval holds for exactly the goal, intent and decisions it was given for", () => {
  const { goal, write, keep, gap } = approvedGoal();
  equal(gap(), null);
  write(intentFile, "# Intent\r\n\r\nOne thing.\r\n");
  equal(gap(), null);
  write(intentFile, "# Intent\n\nTwo things.\n");
  match(gap()!, /changed after the approval/);
  write(intentFile, "# Intent\n\nOne thing.\n");
  write(decisionsFile, "# Synthesis\n\nThat way.\n");
  match(gap()!, /changed after the approval/);
  write(decisionsFile, "# Synthesis\n\nThis way.\n");
  keep({ ...goal, notes: [...goal.notes, "One more."] });
  match(gap()!, /changed after the approval/);
  keep(goal);
  equal(gap(), null);
});

test("an approval of the measure alone is none of the intent and the decisions", () => {
  const { goal, keep, gap } = approvedGoal();
  keep({ ...goal, approved: { date: "2026-12-27", pullRequest: 1 } });
  match(gap()!, /nobody approved/);
});

test("a goal that changed stops the build before the next wave until it is approved", async () => {
  let gap: string | null = null;
  let asked = 0;
  const run = await build([first, { ...after, id: "T002" }], undefined, {}, undefined, () => {
    const now = gap;
    // The first wave starts with an approval; whatever comes after it finds the goal changed.
    if (++asked === 1) gap = "the goal changed";
    return now;
  });
  const end = await run.start();
  deepEqual([end.built, end.reason, end.needsApproval], [null, "the goal changed", true]);
  deepEqual(readTasks(run.project).map((task) => task.status), ["done", "pending"]);
  const jobs = run.kinds().length;
  gap = null;
  asked = 1;
  const again = await run.start();
  deepEqual([again.reason, again.needsApproval], [null, false]);
  equal(run.kinds().length > jobs, true);
  equal(readTasks(run.project).every((task) => task.status === "done"), true);
});

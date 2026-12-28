import { deepEqual, equal, match } from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import { runBuild } from "../src/engine/build-loop.js";
import { readTasks } from "../src/engine/engine-files.js";
import { planSlice } from "../src/engine/plan-loop.js";
import { taskCheck } from "../src/engine/proofs.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import type { JobCall, Reply } from "./diagnosis-harness.js";
import { fixtureGoal, revise, type GoalReplies } from "./goal-fixtures.js";
import { after, first, writes } from "./gsd-path-build.js";
import { decidedBeside, planFiles, type PlannedTask } from "./gsd-path-project.js";
import { wave } from "./gsd-path-wave.js";

type Files = Readonly<Record<string, string>>;
const secondTask: PlannedTask = { ...after, id: "T002" };
const good = planFiles([first, secondTask]);
const taskOne = ".project/tasks/T001-write.md";

/** A planner that leaves these files behind. */
const plans = (files: Files) => (call: JobCall): Reply => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(call.workspace.folder, path)), { recursive: true });
    writeFileSync(join(call.workspace.folder, path), text);
  }
  return { answer: { outcome: "planned", summary: "Two tasks." } };
};
const approves: Reply = { answer: { verdict: "approve", summary: "It holds.", findings: [] } };

/** The planning of a decided goal by a harness that may be started again. */
async function planning(replies: GoalReplies) {
  const run = await wave({ ...writes, ...replies });
  const beside = await decidedBeside(run.folder, run.root);
  const { engine, project } = beside;
  const waits: number[] = [];
  const dependencies = {
    ...run.dependencies,
    engine,
    agents: () => run.agents,
    createScratchFolder,
    quota: new QuotaWaiter("test", async (time) => void waits.push(time)),
  };
  const { threadId, options, goal } = run.shared;
  const brief = {
    goal: fixtureGoal,
    assessment: goal.assessment!,
    history: [],
    sizeLimit: 400,
    cases: ["build-alpha", "career-beta"],
    keptTests: [],
  };
  const records = join(run.root, "planning");
  const signal = new AbortController().signal;
  const read = (path: string) => readFileSync(join(project, path), "utf8");
  return {
    ...run,
    ...beside,
    waits,
    read,
    phase: () => /^phase: (\S+)\nstatus: (\S+)/m.exec(read(".project/STATE.md"))!.slice(1),
    kept: () => readdirSync(join(records, "jobs")).sort(),
    plan: (approvalGap: () => string | null = () => null) =>
      planSlice(
        dependencies,
        { threadId, options, brief, report: "{}", project, records, approvalGap },
        signal,
      ),
    build: () => {
      const { planOf: _, ...shared } = run.shared;
      const build = { project, proofs: beside.proofs, records: join(run.root, "build") };
      const limits = { capacity: 2, patience: 5, approvalGap: () => null };
      return runBuild({ ...run.dependencies, engine }, { ...shared, ...build, ...limits }, signal);
    },
  };
}

test("an attacked plan is planned again, approved without a person, and can be built", async () => {
  const prompts: string[] = [];
  const run = await planning({
    "goal-plan": (call, attempt) => {
      prompts.push(call.prompt);
      const own = (path: string) => readFileSync(join(call.workspace.folder, path), "utf8");
      // The second time it finds its plan where it left it, and changes one file.
      if (attempt === 2) return plans({ [taskOne]: own(taskOne).replace("missing", "gone") })(call);
      const weak = good[taskOne]!.replace(taskCheck(first.files!), "harness");
      const intent = own(".project/intent/INTENT.md").replace("One developer.", "Everybody.");
      const others = { ".project/intent/INTENT.md": intent, "Core/Stray.cs": "class S { }" };
      return plans({ ...good, [taskOne]: weak, ...others })(call);
    },
    "goal-challenge": (_, attempt) =>
      attempt === 1 ? { answer: revise("T001 names no caller.") } : approves,
  });
  deepEqual(await run.plan(), {
    reason: null,
    needsApproval: false,
    spentMs: 4000,
    jobs: ["plan", "challenge", "plan", "challenge"].map((kind, at) => `wf-1/slice/${kind}/${at < 2 ? 1 : 2}`),
  });
  deepEqual(run.phase(), ["plan", "done"]);
  equal(prompts[0]!.includes("T001 names no caller."), false);
  match(prompts[1]!, /T001 names no caller\./);
  match(run.read(taskOne), /It is gone\./);
  // The harness's check stands where the planner wrote none, and only the plan was taken.
  equal(run.read(taskOne).includes(taskCheck(first.files!)), true);
  match(run.read(".project/intent/INTENT.md"), /One developer\./);
  equal(run.kept().length, 4);
  // A finished planning is not repeated.
  equal((await run.plan()).reason, null);
  equal(run.kinds().length, 4);
  const end = await run.build();
  equal(end.reason, null);
  equal(readTasks(run.project).every((task) => task.status === "done"), true);
});

test("a plan that breaks a rule reaches no challenger, and the third one ends the planning", async () => {
  const outside: PlannedTask = { ...first, files: ["workflow/src/main.ts"] };
  const seen: string[] = [];
  const run = await planning({
    "goal-plan": (call, attempt) => {
      seen.push(call.prompt);
      if (attempt === 1) return plans(planFiles([outside, secondTask]))(call);
      // GSD Path's own check: T002 waits for a task that is not there.
      const lost = planFiles([first, { ...secondTask, deps: ["T009"] }]);
      return plans(attempt === 2 ? lost : { [taskOne]: "no front matter" })(call);
    },
  });
  const end = await run.plan();
  match(end.reason!, /refused 3 times: .*T001-write\.md: .*no front matter/);
  deepEqual(run.kinds(), ["goal-plan", "goal-plan", "goal-plan"]);
  match(seen[1]!, /T001: files: 'workflow\/src\/main\.ts' is outside/);
  match(seen[2]!, /GSD Path's check of the plan failed.*T009/);
  deepEqual(run.phase(), ["plan", "active"]);
});

test("no plan is made or approved while the goal's approval does not hold", async () => {
  const run = await planning({ "goal-plan": plans(good), "goal-challenge": () => approves });
  deepEqual(await run.plan(() => "nobody approved it"), {
    reason: "nobody approved it", needsApproval: true, spentMs: 0, jobs: [],
  });
  deepEqual(run.phase(), ["decide", "done"]);
  let asked = 0;
  const changed = await run.plan(() => (++asked === 1 ? null : "the goal changed"));
  deepEqual([changed.reason, changed.needsApproval, changed.jobs.length], ["the goal changed", true, 2]);
  deepEqual(run.phase(), ["plan", "active"]);
  equal((await run.plan()).reason, null);
  deepEqual(run.phase(), ["plan", "done"]);
  equal(run.kinds().length, 2);
});

test("a usage limit pauses the planning, which then asks the same job again", async () => {
  const limit: Reply = { failure: { kind: "quota_exhausted", message: "limit" } };
  const run = await planning({
    "goal-plan": (call, attempt) => (attempt === 1 ? limit : plans(good)(call)),
    "goal-challenge": () => approves,
  });
  equal((await run.plan()).reason, null);
  deepEqual(run.waits, [60_000]);
  deepEqual(run.kinds(), ["goal-plan", "goal-plan", "goal-challenge"]);
});

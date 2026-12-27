import { deepStrictEqual, equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { goalsFolder, type GoalFile } from "../src/goal/goal-file.js";
import { checkGuarded } from "../src/goal/guarded-goals.js";
import { goalRecordPath, goalSha256 } from "../src/goal/met-goal.js";
import type { ClosureReport } from "../src/goal/model-assessment.js";
import { scratch } from "./diagnosis-fixtures.js";
import { fixtureGoal } from "./goal-fixtures.js";

/** A project with `goals`, whose records say that each was met as `met` has it. */
function project(goals: readonly GoalFile[], met: readonly GoalFile[] = goals): string {
  const root = scratch();
  mkdirSync(join(goalsFolder(root), "met"), { recursive: true });
  for (const goal of goals) {
    writeFileSync(join(goalsFolder(root), `${goal.name}.json`), JSON.stringify(goal));
  }
  for (const goal of met) {
    const record = {
      schemaVersion: 1,
      goal: goal.name,
      goalSha256: goalSha256(goal),
      thread: "wf-1",
      metUtc: "2026-12-27T00:00:00Z",
    };
    writeFileSync(join(root, goalRecordPath(goal.name)), JSON.stringify(record));
  }
  return root;
}

function report(uses: number, targetFramework = ".NETStandard,Version=v2.0"): ClosureReport {
  const findings = Array.from({ length: uses }, (_, index) => ({
    type: "Model",
    member: `Save${index}`,
    kind: "reference" as const,
    target: "System.Xml.XmlNode",
  }));
  const seen = { assemblies: [], types: ["Model"], implementers: [] };
  return { schemaVersion: 1, root: "Model", targetFramework, findings, ...seen };
}

const unasked = (): never => {
  throw new Error("nothing is to be measured");
};

test("a build that brings back one forbidden use or another framework breaks a met goal", () => {
  const root = project([fixtureGoal]);
  deepStrictEqual(checkGuarded(root, () => report(0), unasked), { kept: ["plain-model"], problems: [] });
  const one = checkGuarded(root, () => report(1), unasked);
  deepStrictEqual(one.kept, []);
  match(one.problems.join(), /plain-model was met.*\n  Model\.Save0: reference System\.Xml\.XmlNode$/);
  match(checkGuarded(root, () => report(25), unasked).problems.join(), /Save19.*\n  and 5 more$/);
  const framework = checkGuarded(root, () => report(0, ".NETFramework,Version=v4.8.1"), unasked);
  match(framework.problems.join(), /Core\.dll targets \.NETFramework/);
});

test("only goals with a record are measured", () => {
  deepStrictEqual(checkGuarded(scratch(), unasked, unasked), { kept: [], problems: [] });
  deepStrictEqual(checkGuarded(project([fixtureGoal], []), unasked, unasked), { kept: [], problems: [] });
});

test("a changed or removed goal does not end its guard unseen", () => {
  const eased = { ...fixtureGoal, notes: ["changed"] };
  const changed = checkGuarded(project([eased], [fixtureGoal]), () => report(0), unasked);
  match(changed.problems.join(), /plain-model changed since it was met.*delete workflow\/goals\/met/);
  const gone = checkGuarded(project([], [fixtureGoal]), () => report(0), unasked);
  match(gone.problems.join(), /records a goal that does not exist/);
});

test("the command says what is wrong by its exit status", () => {
  const program = join(dirname(fileURLToPath(import.meta.url)), "../src/goal/check-guarded.ts");
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["--import", "tsx", program, ...args], { encoding: "utf8" });
  const none = run(project([fixtureGoal], []), "app");
  deepStrictEqual([none.status, none.stdout.trim()], [0, "Met goals this build keeps: none"]);
  equal(run(project([], [fixtureGoal]), "app").status, 1);
  equal(run().status, 2);
});

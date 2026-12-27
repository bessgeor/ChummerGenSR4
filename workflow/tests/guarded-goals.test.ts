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
import type { QuickTests } from "../src/goal/quick-tests.js";
import { scratch } from "./diagnosis-fixtures.js";
import { fixtureGoal, testedGoal } from "./goal-fixtures.js";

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

/** Checks a project whose build shows `closure`, and whose quick tests run what `tests` says. */
const check = (
  root: string,
  closure: () => ClosureReport,
  tests: QuickTests | string | null = null,
) => checkGuarded(root, { closure, quickTests: async () => tests });

test("a build that brings back one forbidden use or another framework breaks a met goal", async () => {
  const root = project([fixtureGoal]);
  deepStrictEqual(await check(root, () => report(0)), { kept: ["plain-model"], problems: [] });
  const one = await check(root, () => report(1));
  deepStrictEqual(one.kept, []);
  match(one.problems.join(), /plain-model was met.*\n  Model\.Save0: reference System\.Xml\.XmlNode$/);
  match((await check(root, () => report(25))).problems.join(), /Save19.*\n  and 5 more$/);
  const framework = await check(root, () => report(0, ".NETFramework,Version=v4.8.1"));
  match(framework.problems.join(), /Core\.dll targets \.NETFramework/);
});

test("only goals with a record are measured", async () => {
  const never = (): ClosureReport => {
    throw new Error("nothing is to be measured");
  };
  deepStrictEqual(await check(scratch(), never), { kept: [], problems: [] });
  deepStrictEqual(await check(project([fixtureGoal], []), never), { kept: [], problems: [] });
});

test("a changed or removed goal does not end its guard unseen", async () => {
  const eased = { ...fixtureGoal, notes: ["changed"] };
  const changed = await check(project([eased], [fixtureGoal]), () => report(0));
  match(changed.problems.join(), /plain-model changed since it was met.*delete workflow\/goals\/met/);
  const gone = await check(project([], [fixtureGoal]), () => report(0));
  match(gone.problems.join(), /records a goal that does not exist/);
});

test("a met goal that quick tests keep is broken when they run less than it asks for", async () => {
  const root = project([testedGoal]);
  const tests = (untested: string[]) => check(root, () => report(0), { methods: 10, untested });
  deepStrictEqual(await tests(["Core.dll: Model.Save()"]), { kept: ["plain-model"], problems: [] });
  const lost = await tests(["Core.dll: Model.Load()", "Core.dll: Model.Save()"]);
  deepStrictEqual(lost.kept, []);
  match(
    lost.problems.join(),
    /run 8 of 10 methods \(80 %, 90 % needed\)\. No quick test runs:\n  Core\.dll: Model\.Load/,
  );
  const failed = await check(root, () => report(1), "The tests that keep it fail");
  deepStrictEqual([failed.kept.length, failed.problems.length], [0, 2]);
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

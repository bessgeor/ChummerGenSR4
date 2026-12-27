// What the project's own goal files say. The goals' code is tested with goals made for the tests.
import { deepStrictEqual, equal, match, ok, throws } from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Exceptions, readCoverageGoal } from "../src/coverage/coverage-goal.js";
import { compiledSourcePaths, processGit } from "../src/diagnosis/source-snapshot.js";
import {
  CoverageGoalSchema,
  GoalFileSchema,
  goalsFolder,
  inAreas,
  readGoal,
  readGoalFile,
} from "../src/goal/goal-file.js";
import { brokenWaysHere } from "../src/goal/goals-here.js";
import { readGoals, recordMet } from "../src/goal/met-goal.js";
import { harnessRoot } from "../src/harness-root.js";
import { SetupError } from "../src/host/setup-error.js";
import { buildSourceInventory } from "../src/inventory/source-inventory.js";
import { projectRoot } from "../src/project-root.js";
import { scratch } from "./diagnosis-fixtures.js";

const metUtc = new Date("2026-12-27T10:00:00Z");

test("the character model's goal asks for .NET Standard, a model without XML, short whole files and narrow lines", () => {
  const goal = readGoal(projectRoot, "character-model");
  deepStrictEqual(goal.preferences, {
    maximumFileLines: 600,
    maximumLineWidth: 100,
    wholeTypes: true,
  });
  equal(goal.measure.targetFramework, ".NETStandard,");
  ok(goal.measure.forbiddenNamespaces.includes("System.Xml"));
  // No agent may change the goal, its measure, the released app or what the screens are compared
  // with.
  for (const path of [
    "workflow/goals/character-model.json",
    "parity/src/Parity.ModelClosure/Program.cs",
    "bin/ChummerGenSR4.exe",
    "parity/cases/characters.json",
  ]) {
    equal(inAreas(goal.areas, path), false, path);
  }
  throws(() => readGoal(projectRoot, "no-such-goal"), SetupError);
  throws(() => readGoal(projectRoot, "../goals/character-model"), SetupError);
});

test("every goal file has the one shape, a proof for each sentence and a person's approval", () => {
  const files = readdirSync(goalsFolder(projectRoot)).filter((file) => file.endsWith(".json"));
  const goals = files.map((file) =>
    GoalFileSchema.parse(JSON.parse(readFileSync(join(goalsFolder(projectRoot), file), "utf8"))),
  );
  deepStrictEqual(goals.map((goal) => `${goal.name}.json`), files);
  for (const goal of goals) {
    ok(goal.statements.some((item) => item.proof === "measure"), goal.name);
    ok(goal.after === undefined || goals.some((other) => other.name === goal.after), goal.name);
  }
  throws(() => readGoal(projectRoot, "coverage"), SetupError, "it is no goal of the source");
});

test("the goal asks for everything but what a person agreed to leave out, which the source has", () => {
  const real = readCoverageGoal(projectRoot, "coverage");
  deepStrictEqual([...new Set(Object.values(real.measure.atLeast))], [100]);
  const source = buildSourceInventory(
    projectRoot,
    compiledSourcePaths(projectRoot, processGit(projectRoot)),
  );
  const left = { controls: new Exceptions(real.measure, "controls"), actions: new Exceptions(real.measure, "actions") };
  for (const item of source.classes) {
    for (const control of item.controls) left.controls.take(`${item.name}.${control.name}`);
    for (const interaction of item.interactions) left.actions.take(interaction.id);
  }
  // A stale pattern would leave nothing out, and a loose one more than was agreed.
  deepStrictEqual([...left.controls.found.values()].map((items) => items.length), [10, 4, 3, 2, 10]);
  deepStrictEqual([...left.actions.found.values()].map((items) => items.length), [7, 3, 1]);
  // Only the menus' separators are put off; everything else stays out.
  deepStrictEqual(
    real.measure.exceptions.filter((item) => item.until !== undefined).flatMap((item) => item.controls).sort(),
    [...left.controls.found.values()].at(-1)!.sort(),
  );
  // Members are named one by one, so that a new one is never left out with them.
  for (const measure of ["methods", "properties"] as const) {
    const named = real.measure.exceptions.flatMap((item) => (item[measure] === undefined ? [] : [item[measure]]));
    ok(named.length === 1 && Array.isArray(named[0]) && new Set(named[0]).size === named[0].length);
  }
});

test("a met coverage goal's ways are checked on another source, and an unmet one's are not", () => {
  const paths = { repositoryRoot: projectRoot, workflowFolder: join(scratch("goal-ways-"), "workflow") };
  deepStrictEqual(brokenWaysHere(paths, projectRoot, []), []);
  const goal = readGoalFile(projectRoot, "coverage", CoverageGoalSchema);
  const folder = join(paths.workflowFolder, "coverage");
  recordMet(folder, goal, "wf-1", metUtc);
  const ways = { schemaVersion: 1, goal: "coverage", cases: {} };
  writeFileSync(join(folder, "coverage-ways.json"), JSON.stringify(ways));
  const [broken] = brokenWaysHere(paths, projectRoot, []);
  equal(broken!.goal, "coverage");
  match(broken!.text, /controls have no way/);
});

test("each committed goal has a rule that lasts, about files that exist", () => {
  // A rule may also be about the harness, which can be another folder.
  const exists = (file: string) => [projectRoot, harnessRoot].some((root) => existsSync(join(root, file)));
  for (const goal of readGoals(projectRoot).values()) {
    ok(goal.rules?.some((rule) => rule.lasts), goal.name);
    for (const file of goal.rules!.flatMap((rule) => rule.files)) ok(exists(file), `${goal.name}: ${file}`);
  }
});

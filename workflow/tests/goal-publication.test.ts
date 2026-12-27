import { deepStrictEqual, equal, match, ok, throws } from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CoverageGoalSchema, readGoalFile, type GoalFile } from "../src/goal/goal-file.js";
import {
  blockGoal,
  brokenWaysHere,
  goalsMetHere,
  goalsReady,
  standingLines,
} from "../src/goal/goals-here.js";
import { goalSha256, readGoals, recordMet } from "../src/goal/met-goal.js";
import { publishGoals } from "../src/publication/goal-publication.js";
import type { Publication } from "../src/publication/publication-document.js";
import { gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { publishingRepository } from "./publication-fixtures.js";
import { scratch } from "./diagnosis-fixtures.js";

const checkout = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const statements: GoalFile["statements"] = [{ says: "The model is clean.", proof: "measure", kept: "measure" }];
const approved = { date: "2026-12-27", pullRequest: 1 };

function goalFile(name: string, extra: Partial<GoalFile> = {}): GoalFile {
  return {
    schemaVersion: 2,
    name,
    title: `Goal ${name}`,
    statements,
    notes: [],
    approved,
    step: "develop",
    measure: {
      tool: "model-closure",
      assembly: "A.dll",
      root: "A.B",
      forbiddenNamespaces: ["System.Xml"],
      targetFramework: ".NETStandard,",
    },
    acceptance: { comparison: "The cases match.", tests: [] },
    preferences: { maximumFileLines: 600, maximumLineWidth: 100, wholeTypes: true },
    areas: ["Core/"],
    ...extra,
  } as GoalFile;
}

const path = (name: string) => `workflow/goals/${name}.json`;
const recorded = "workflow/goals/met/model.json";
const metUtc = new Date("2026-12-27T10:00:00Z");
const nothing: Publication = {
  failure: null,
  fixes: [],
  cases: { failure: null, discoveries: [] },
};

function publishing(goal: GoalFile, gate: () => GateState = () => "passed") {
  const files = { [path(goal.name)]: JSON.stringify(goal) };
  const repository = publishingRepository(files, { gate });
  const paths = {
    repositoryRoot: repository.folder,
    workflowFolder: join(scratch("goal-publication-"), "workflow"),
  };
  const meet = (met: GoalFile, thread: string) =>
    recordMet(join(paths.workflowFolder, "goals"), met, thread, metUtc);
  const publish = (earlier = nothing) =>
    publishGoals(
      {
        git: repository.git,
        host: gitHubHost(repository.git, repository.gh),
        metGoals: () => goalsMetHere(paths),
        now: repository.now,
        sleep: repository.pass,
        stopRequested: () => false,
        log: (line) => repository.lines.push(line),
      },
      earlier,
    );
  const reasons = async (earlier = nothing) =>
    (await publish(earlier)).goals.map((item) => item.reason);
  return { ...repository, paths, meet, publish, reasons };
}

test("a met goal's record becomes a pull request, merged once, and the checkout stays", async () => {
  const goal = goalFile("model");
  const repository = publishing(goal);
  deepStrictEqual(await repository.publish(), { failure: null, goals: [] });
  repository.meet(goal, "wf-1");
  repository.meet(goal, "wf-2");
  const before = [repository.plain("rev-parse", "HEAD"), repository.plain("status", "--porcelain")];
  const { goals } = await repository.publish();
  deepStrictEqual(goals, [{
    goal: "model",
    thread: "wf-1",
    status: "merged",
    pullRequest: "https://example.test/o/r/pull/1",
    reason: null,
  }]);
  deepStrictEqual(JSON.parse(repository.onDefault(recorded)), {
    schemaVersion: 1,
    goal: "model",
    goalSha256: goalSha256(goal),
    thread: "wf-1",
    metUtc: metUtc.toISOString(),
  });
  const { branch, body } = repository.pulls[0]!;
  equal(branch, "loop-goal/model/wf-1");
  ok(body.includes("- The model is clean."));
  deepStrictEqual(
    [repository.plain("rev-parse", "HEAD"), repository.plain("status", "--porcelain")],
    before,
  );
  deepStrictEqual(await repository.publish(), { failure: null, goals: [] });
});

test("no record is published while the default branch lacks what the goal was met with", async () => {
  const goal = goalFile("model");
  const repository = publishing(goal);
  repository.meet(goal, "wf-1");
  const open = { status: "not_merged", pullRequest: null, reason: "CI's gate failed" } as const;
  const fix = await repository.reasons({ ...nothing, fixes: [{ fix: "wf-1/s-1", ...open }] });
  match(fix[0]!, /lacks a fix/);
  const discovery = { discovery: "disc-1", cases: ["a@b"], withheld: [], ...open };
  const cases = { failure: null, discoveries: [discovery] };
  match((await repository.reasons({ ...nothing, cases }))[0]!, /lacks a case/);
  // Somebody changed the goal on the default branch.
  repository.onMain({ [path("model")]: JSON.stringify(goalFile("model", { title: "Other" })) });
  match((await repository.reasons())[0]!, /another version of the goal/);
  equal(repository.pulls.length, 0);
});

test("a coverage goal's record goes with the ways that keep it, and not without them", async () => {
  const goal = { ...readGoalFile(checkout, "coverage", CoverageGoalSchema), approved };
  const repository = publishing(goal);
  const folder = join(repository.paths.workflowFolder, "coverage");
  recordMet(folder, goal, "wf-1", metUtc);
  deepStrictEqual(await repository.reasons(), ["the ways that keep the goal are missing"]);
  const reaches = { controls: ["frmMain.mnuFile"] };
  const cases = { "build-a": { sha256: "1", reaches } };
  const ways = { schemaVersion: 1, goal: "coverage", cases };
  writeFileSync(join(folder, "coverage-ways.json"), JSON.stringify(ways));
  deepStrictEqual(await repository.reasons(), [null]);
  deepStrictEqual(JSON.parse(repository.onDefault("workflow/goals/ways/coverage.json")), ways);
  ok(repository.onDefault("workflow/goals/met/coverage.json").includes("wf-1"));
});

test("a pull request that waits is taken up again, and a closed one is not replaced", async () => {
  const goal = goalFile("model");
  let gate: GateState = "failed";
  const repository = publishing(goal, () => gate);
  repository.meet(goal, "wf-1");
  deepStrictEqual(await repository.reasons(), ["CI's gate failed"]);
  repository.pulls[0] = { ...repository.pulls[0]!, state: "CLOSED" };
  gate = "passed";
  deepStrictEqual(await repository.reasons(), ["it was closed without a merge"]);
  repository.pulls[0] = { ...repository.pulls[0]!, state: "OPEN" };
  deepStrictEqual(await repository.reasons(), [null]);
  equal(repository.pulls.length, 1);
});

test("a goal is proposed, waiting, approved or guarded, and a changed goal is guarded no more", () => {
  const root = scratch("goal-standings-");
  const paths = { repositoryRoot: root, workflowFolder: join(root, "out", "workflow") };
  const write = (goal: GoalFile) => {
    mkdirSync(join(root, "workflow", "goals", "met"), { recursive: true });
    writeFileSync(join(root, path(goal.name)), JSON.stringify(goal));
  };
  deepStrictEqual(standingLines(paths), []);
  const first = goalFile("first");
  write(first);
  write(goalFile("second", { after: "first" }));
  write(goalFile("third", { approved: undefined }));
  deepStrictEqual(standingLines(paths), [
    "Goal first: approved",
    "Goal second: waiting for first",
    "Goal third: proposed",
  ]);
  recordMet(join(paths.workflowFolder, "goals"), first, "wf-1", metUtc);
  deepStrictEqual(standingLines(paths).slice(0, 2), [
    "Goal first: guarded",
    "Goal second: approved",
  ]);
  const changed = goalFile("first", { title: "Other" });
  write(changed);
  equal(standingLines(paths)[0], "Goal first: approved");
  // Another machine met it, and the repository says so.
  const met = { goalSha256: goalSha256(changed), thread: "wf-9", metUtc: metUtc.toISOString() };
  const record = { schemaVersion: 1, goal: "first", ...met };
  writeFileSync(join(root, "workflow/goals/met/first.json"), JSON.stringify(record));
  equal(standingLines(paths)[0], "Goal first: guarded");
  // A met goal in the way blocks another until a person changes one of them or takes the guard off.
  const now = new Date(0);
  blockGoal(paths, { goal: "second", by: ["first"] }, "loop-1", now);
  match(standingLines(paths)[1]!, /^Goal second: blocked by first, .*a person has to decide$/);
  deepStrictEqual(goalsReady(paths), []);
  write(goalFile("second", { title: "Other" }));
  deepStrictEqual(goalsReady(paths), ["second"]);
  blockGoal(paths, { goal: "second", by: ["first"] }, "loop-1", now);
  deepStrictEqual(goalsReady(paths), []);
  rmSync(join(root, "workflow/goals/met/first.json"));
  deepStrictEqual(goalsReady(paths), ["first", "second"]);
  write(goalFile("second", { after: "first" }));
  write(goalFile("first", { after: "second" }));
  throws(() => readGoals(root), /waits for itself/);
});

test("a met coverage goal's ways are checked on another source, and an unmet one's are not", () => {
  const paths = { repositoryRoot: checkout, workflowFolder: join(scratch("goal-ways-"), "workflow") };
  deepStrictEqual(brokenWaysHere(paths, checkout, []), []);
  const goal = readGoalFile(checkout, "coverage", CoverageGoalSchema);
  const folder = join(paths.workflowFolder, "coverage");
  recordMet(folder, goal, "wf-1", metUtc);
  const ways = { schemaVersion: 1, goal: "coverage", cases: {} };
  writeFileSync(join(folder, "coverage-ways.json"), JSON.stringify(ways));
  const [broken] = brokenWaysHere(paths, checkout, []);
  equal(broken!.goal, "coverage");
  match(broken!.text, /controls have no way/);
});

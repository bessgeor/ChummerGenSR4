import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { InMemoryStore } from "@langchain/langgraph";
import { SetupError } from "../src/host/setup-error.js";
import { parseArguments, type Arguments } from "../src/options/arguments.js";
import { resolveRunOptions } from "../src/options/run-options.js";
import type { Patch } from "../src/repair/patch.js";
import {
  currentGoal,
  goalsFolder,
  GoalFileSchema,
  inAreas,
  readGoal,
  SourceGoalSchema,
  type SourceGoal,
} from "../src/goal/goal-file.js";
import { changedTests, countTests, guardStep } from "../src/goal/goal-guard.js";
import {
  describeHistory,
  goalHistory,
  GoalHistoryEntrySchema,
  goalNames,
  mayPrepare,
  recordStep,
  tunedSize,
  type GoalHistoryEntry,
} from "../src/goal/goal-history.js";
import { privateLines } from "../src/goal/goal-guard.js";
import { buildErrors, ProcessGoalHost, readTestResults } from "../src/goal/goal-host.js";
import type { HostRunner } from "../src/host/host-runner.js";
import type { WorkflowPaths } from "../src/paths.js";
import { validatePlan } from "../src/goal/goal-schemas.js";
import { restoreLineEndings } from "../src/goal/line-endings.js";
import {
  assessReport,
  noProgress,
  remaining,
  type ModelAssessment,
} from "../src/goal/model-assessment.js";
import { normalSave } from "../src/goal/save-proof.js";
import { areEnough, describeQuickTests } from "../src/goal/quick-tests.js";
import { styleOf } from "../src/goal/style-report.js";
import { scratch } from "./diagnosis-fixtures.js";
import { fixtureGoal, goalPlan, testedGoal } from "./goal-fixtures.js";

const checkout = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("the character model's goal asks for .NET Standard, a model without XML, short whole files and narrow lines", () => {
  const goal = readGoal(checkout, "character-model");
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
  throws(() => readGoal(checkout, "no-such-goal"), SetupError);
  throws(() => readGoal(checkout, "../goals/character-model"), SetupError);
});

test("every goal file has the one shape, a proof for each sentence and a person's approval", () => {
  const files = readdirSync(goalsFolder(checkout)).filter((file) => file.endsWith(".json"));
  const goals = files.map((file) =>
    GoalFileSchema.parse(JSON.parse(readFileSync(join(goalsFolder(checkout), file), "utf8"))),
  );
  deepStrictEqual(goals.map((goal) => `${goal.name}.json`), files);
  for (const goal of goals) {
    ok(goal.statements.some((item) => item.proof === "measure"), goal.name);
    ok(goal.after === undefined || goals.some((other) => other.name === goal.after), goal.name);
  }
  throws(() => readGoal(checkout, "coverage"), SetupError, "it is no goal of the source");
});

test("a goal says what keeps each sentence, and what the quick tests that keep one need", () => {
  const goal = testedGoal;
  const { quickTests, ...without } = goal;
  const desktop = goal.acceptance.tests.filter((item) => item.desktop);
  for (const wrong of [
    without,
    { ...fixtureGoal, quickTests },
    { ...goal, statements: [{ says: "It holds.", proof: "measure" }] },
    { ...goal, acceptance: { ...goal.acceptance, tests: desktop } },
  ])
    ok(!SourceGoalSchema.safeParse(wrong).success, JSON.stringify(wrong));
  // Nothing is said to be enough before it was measured, and the share is never rounded up.
  deepStrictEqual([areEnough(fixtureGoal, null), areEnough(goal, null)], [true, false]);
  const most = { methods: 1000, untested: ["Core.dll: Model.Load()"] };
  match(describeQuickTests(goal, { ...most, methods: 1001 }), /1000 of 1001 methods \(99\.9 %/);
  equal(areEnough({ ...goal, quickTests: { ...quickTests!, atLeast: 100 } }, most), false);
});

test("a thread keeps its goal, except one of a shape that an earlier program wrote", () => {
  const goal = readGoal(checkout, "character-model");
  const kept = { ...goal, title: "As it was at the start" };
  equal(currentGoal(checkout, kept, SourceGoalSchema), kept);
  const old = { schemaVersion: 1, name: goal.name, objective: [] } as unknown as SourceGoal;
  deepStrictEqual(currentGoal(checkout, old, SourceGoalSchema), goal);
});

function start(args: string[]): Arguments {
  const command = parseArguments(args);
  if (command.kind !== "start") throw new Error(`expected start, got ${command.kind}`);
  return command.arguments;
}

test("--goal reads the goal's file into the options, with the profile's limits, and needs everything a step is accepted by", () => {
  const root = scratch("workflow-goal-options-");
  const goal = resolveRunOptions(
    start(["--goal", "character-model"]),
    { goal: { steps: 2, stepMinutes: 90 } },
    { LOCALAPPDATA: root },
    checkout,
  ).goal!;
  deepStrictEqual(
    [
      goal.file.name,
      goal.steps,
      goal.rounds,
      goal.reviewRounds,
      goal.budgetMinutes,
      goal.stepMinutes,
    ],
    ["character-model", 2, 6, 3, 240, 90],
  );
  equal(resolveRunOptions(start([]), {}, { LOCALAPPDATA: root }, root).goal, null);
  throws(
    () => resolveRunOptions(start(["--goal", "unknown"]), {}, { LOCALAPPDATA: root }, root),
    /no goal 'unknown'/,
  );
  for (const option of [
    ["--only", "triage"],
    ["--no-diagnosis"],
    ["--no-repair"],
    ["--no-widening"],
    ["--unattended"],
  ]) {
    throws(
      () => parseArguments(["--goal", "character-model", ...option]),
      (error: Error) => error instanceof SetupError && error.message.includes(option[0]!),
    );
  }
});

const measure = (uses: number, onTarget = false): ModelAssessment => ({
  commit: "c",
  uses,
  types: 9,
  targetFramework: onTarget ? ".NETStandard,Version=v2.0" : ".NETFramework,Version=v4.8",
  onTarget,
  byType: [],
  implementers: [],
  report: "model.json",
});

test("a step makes progress when less is left of the goal; a preparatory one may only not make it worse", () => {
  equal(remaining(measure(0)), 1);
  equal(remaining(measure(0, true)), 0);
  equal(noProgress(measure(10), measure(9), false), null);
  equal(noProgress(measure(10), measure(10, true), false), null);
  match(noProgress(measure(10), measure(10), false)!, /still has 10/);
  equal(noProgress(measure(10), measure(10), true), null);
  match(noProgress(measure(10), measure(11), true)!, /more than the 10 before/);
  match(noProgress(measure(10, true), measure(3), false)!, /had reached the goal's framework/);
  // After an audit's findings the measure has nothing left to lower.
  equal(noProgress(measure(0, true), measure(0, true), false), null);
});

const patch = (files: Partial<Patch["files"][number]>[], change: Partial<Patch> = {}): Patch =>
  ({
    text: "",
    added: 5,
    removed: 5,
    others: [],
    files: files.map((file) => ({ path: "Core/a.cs", binary: false, ...file })) as Patch["files"],
    ...change,
  }) as Patch;
const counted = { tests: 3, rows: 2, skipped: 0 };

test("a step is refused outside the goal's areas, for other files, too large, or with fewer or skipped tests", () => {
  const guard = (change: Patch, after = counted) =>
    guardStep(change, fixtureGoal, 100, counted, after);
  deepStrictEqual(guard(patch([{}, { path: "tests/New.cs" }, { path: "Core/Core.csproj" }])), []);
  match(guard(patch([]))[0]!, /empty/);
  match(guard(patch([{ path: "workflow/goals/plain-model.json" }]))[0]!, /is outside/);
  match(guard(patch([{ path: "Core/run.ps1" }]))[0]!, /no source file/);
  match(guard(patch([{}], { added: 150, removed: 51 }))[0]!, /201 lines changed/);
  match(guard(patch([{}]), { tests: 2, rows: 2, skipped: 0 })[0]!, /the tests shrank/);
  match(guard(patch([{}]), { tests: 3, rows: 2, skipped: 1 })[0]!, /skipped/);
  deepStrictEqual(
    countTests([
      "[Fact] void A() {} [Theory] [InlineData(1)] [InlineData(2)] void B() {}",
      '[Fact(Skip = "later")] void C() {}',
    ]),
    { tests: 3, rows: 2, skipped: 1 },
  );
});

test("the style report names long files, wide added lines and new partial types, and refuses nothing", () => {
  const texts: Record<string, { before: string | null; after: string }> = {
    "Core/long.cs": { before: "1\n2\n3\n", after: "1\n2\n3\n4\n5\n6\n" },
    "Core/split.cs": { before: null, after: "partial class A {}\n" },
    "Core/old.cs": { before: "partial class B {}\n", after: "partial class B { int x; }\n" },
  };
  const wide = "x".repeat(41);
  const text =
    `diff --git a/Core/long.cs b/Core/long.cs\n--- a/Core/long.cs\n+++ ` +
    `b/Core/long.cs\n@@ -3,0 +4,3 @@\n+4\n+${wide}\n+6\n`;
  const style = styleOf(
    fixtureGoal,
    patch(
      Object.keys(texts).map((path) => ({ path })),
      { text },
    ),
    (path, side) => texts[path]![side],
  );
  deepStrictEqual(style, {
    longFiles: [{ path: "Core/long.cs", lines: 6, before: 3 }],
    wideLines: [{ path: "Core/long.cs", count: 1 }],
    partialTypes: ["Core/split.cs"],
  });
});

test("a plan names a task inside the areas with known cases, and lowers the uses after two preparatory steps", () => {
  const errors = (change: Parameters<typeof goalPlan>[0], mayPrepareNow = true) =>
    validatePlan(goalPlan(change), fixtureGoal, ["build-alpha"], mayPrepareNow);
  deepStrictEqual(errors({}), []);
  deepStrictEqual(errors({ files: ["Core", "Core/Models/"] }), []);
  deepStrictEqual(errors({ outcome: "stuck", title: "", files: [], cases: [] }), []);
  match(errors({ files: ["workflow/src/a.ts"] })[0]!, /is outside/);
  ok(errors({ files: ["Core/../bin/data"] }).length > 0);
  match(errors({ cases: ["build-none"] })[0]!, /no case/);
  match(errors({ title: "a\nb" })[0]!, /not one line/);
  match(errors({ title: "x".repeat(73) })[0]!, /73 characters/);
  match(errors({ preparatory: true }, false)[0]!, /must lower/);
  match(errors({ serves: ["SC2"] })[0]!, /'SC2' is none of SC1/);
  match(errors({ serves: [] })[0]!, /serves is empty/);
  match(errors({ acceptance: [" "] })[0]!, /acceptance is empty/);
  match(errors({ tests: [] })[0]!, /tests is empty/);
  const named = (name: string, project = "tests/Unit.csproj") => errors({ tests: [{ project, name }] });
  deepStrictEqual(named("Unit.Outer+Inner.Works"), []);
  match(named("Works")[0]!, /no Namespace\.Class\.Method/);
  match(named('Unit.Tests.Works" && del')[0]!, /no Namespace\.Class\.Method/);
  match(named("Unit.Tests.Works", "tests/Other.csproj")[0]!, /is none of tests\/Unit\.csproj/);
});

test("a planned test counts as changed when its body, its data or its place changed", () => {
  const source = (body: string, data = "1", other = "") =>
    `class ATests {\n  void Other() { ${other} }\n  [Theory, InlineData(${data})]\n` +
    `  public void Works(int x)\n  {\n    if (x > 0) { ${body} }\n  }\n}`;
  const changed = (after: string[]) =>
    changedTests(["Unit.ATests.Works"], [source("Check(x);")], after);
  deepStrictEqual(changed([source("Check(x);", "1", "Else();").replaceAll("\n", "\r\n")]), []);
  deepStrictEqual(changed([source("")]), ["Unit.ATests.Works"]);
  deepStrictEqual(changed([source("Check(x);", "2")]), ["Unit.ATests.Works"]);
  deepStrictEqual(changed([]), ["Unit.ATests.Works"]);
});

const entry = (change: Partial<GoalHistoryEntry> = {}): GoalHistoryEntry => ({
  schemaVersion: 1,
  goal: "plain-model",
  thread: "wf-1",
  step: "goal-1",
  title: "Split it",
  preparatory: false,
  outcome: "promoted",
  stage: null,
  reason: null,
  leftBefore: 10,
  leftAfter: 4,
  changedLines: 120,
  sizeLimit: 1600,
  rounds: 1,
  modelMilliseconds: 600_000,
  style: { longFiles: 0, wideLines: 0, partialTypes: 0 },
  models: { plan: "p", challenge: "c", develop: "d", review: "r" },
  concludedUtc: "2026-10-01T10:00:00Z",
  ...change,
});
const rejected = (stage: GoalHistoryEntry["stage"]) => entry({ outcome: "rejected", stage });

test("the size of the next task follows from the steps before it", () => {
  equal(tunedSize([]), 1600);
  equal(tunedSize([rejected("review")]), 800);
  equal(tunedSize([rejected("review"), rejected("build"), rejected("screens")]), 400);
  equal(tunedSize([rejected("plan")]), 1600);
  equal(tunedSize([{ ...rejected("job"), rounds: 0 }]), 1600, "a refused plan was not too large");
  equal(tunedSize([entry()]), 1600);
  equal(tunedSize([entry(), entry()]), 3200);
  equal(tunedSize([rejected("tests"), entry(), entry()]), 1600);
  equal(mayPrepare([entry({ preparatory: true })]), true);
  equal(
    mayPrepare([entry({ preparatory: true }), rejected("build"), entry({ preparatory: true })]),
    false,
  );
  equal(mayPrepare([entry({ preparatory: true }), entry()]), true);
});

test("the history keeps every step over all threads, oldest first, and its report sums them up", async () => {
  const store = new InMemoryStore();
  await recordStep(
    store,
    entry({
      thread: "wf-2",
      concludedUtc: "2026-10-02T10:00:00Z",
      outcome: "rejected",
      stage: "tests",
      leftAfter: 10,
    }),
  );
  await recordStep(store, entry());
  await recordStep(store, entry({ goal: "another" }));
  const history = await goalHistory(store, "plain-model");
  deepStrictEqual(
    history.map((item) => item.thread),
    ["wf-1", "wf-2"],
  );
  deepStrictEqual(await goalNames(store), ["another", "plain-model"]);
  const text = describeHistory("plain-model", history).join("\n");
  match(text, /1 of 2 steps promoted \(50%\), 6 fewer left, 20 model minutes/);
  match(text, /Rejected at: tests 1\./);
});

test("test results name the failed tests with their messages, and a build log its errors", () => {
  const trx = `<Results><UnitTestResult testName="A" outcome="Passed" />
    <UnitTestResult testName="B(x: &quot;1&quot;)" outcome="Failed"><Output><ErrorInfo><Message>Expected &lt;3&gt;</Message></ErrorInfo></Output></UnitTestResult>
    <UnitTestResult testName="C" outcome="NotExecuted"></UnitTestResult></Results>`;
  const { tests, failed } = readTestResults(trx);
  equal(tests, 2, "a skipped test did not run");
  // As xUnit writes it: a test's name for people, and the method in its definition.
  const result = (id: string, name: string, outcome = "Passed") =>
    `<UnitTestResult testId="${id}" testName="${name}" outcome="${outcome}" />`;
  const unit = (id: string, className: string, name: string) =>
    `<UnitTest name="shown" storage="t.dll" id="${id}"><Execution id="x" />` +
    `<TestMethod codeBase="T.dll" className="${className}" name="${name}" /></UnitTest>`;
  const results =
    result("1", "nice name") + result("2", "N.A.Two(x: 1)") + result("3", "N.A.Two(x: 2)", "Failed") +
    result("4", "N.A+In.Four") + result("5", "N.A.Five", "NotExecuted");
  const definitions =
    unit("1", "N.A", "One") + unit("2", "N.A", "Two") + unit("3", "N.A", "Two") +
    unit("4", "N.A+In", "Four") + unit("5", "N.A", "Five");
  deepStrictEqual(readTestResults(results + definitions).passed, ["N.A.One", "N.A+In.Four"]);
  deepStrictEqual([...failed], [['B(x: "1")', "Expected <3>"]]);
  equal(
    buildErrors("ok\nA.cs(1,2): error CS1: no\nA.cs(1,2): error CS1: no\nend"),
    "A.cs(1,2): error CS1: no",
  );
  equal(buildErrors("nothing named"), "nothing named");
});

/** Runs a test project whose runs end like this, one after another; "crash" leaves no results. */
async function testRuns(...runs: readonly (readonly string[] | "crash" | "exit" | "hang")[]) {
  const root = scratch("workflow-goal-tests-");
  writeFileSync(join(root, "Unit.csproj"), "");
  let n = 0;
  const host: HostRunner = {
    lanes: [],
    run: async (command) => {
      if (command.args[0] === "build") return 0;
      const failed = runs[n++];
      if (failed === undefined) throw new Error(`run ${n} was not expected`);
      if (failed === "crash") return 1;
      const folder = command.args[command.args.indexOf("--results-directory") + 1]!;
      mkdirSync(join(folder, "id"), { recursive: true });
      if (failed === "hang") {
        const tests = `<Test DisplayName="A" Completed="True" /><Test DisplayName="B" Completed="False" />`;
        writeFileSync(join(folder, "id", "Sequence_1.xml"), tests);
      }
      const names = typeof failed === "string" ? [] : failed;
      const outcome = (name: string) => (names.includes(name) ? "Failed" : "Passed");
      const trx = ["A", "B"].map(
        (name) => `<UnitTestResult testName="${name}" outcome="${outcome(name)}"/>`,
      );
      writeFileSync(join(folder, "results.trx"), trx.slice(0, failed === "hang" ? 1 : 2).join(""));
      return typeof failed === "string" || names.length > 0 ? 1 : 0;
    },
  };
  const never = () => Promise.reject(new Error("not used"));
  const stopped: string[] = [];
  const stop = (folder: string) => void stopped.push(folder);
  const goalHost = new ProcessGoalHost({} as WorkflowPaths, host, never, never, stop);
  const outcome = await goalHost.test({
    label: "tests",
    source: root,
    project: "Unit.csproj",
    desktop: false,
    folder: root,
  });
  equal(stopped.length, n, "no test program may outlive its run");
  return { outcome, runs: n };
}

test("the app is instrumented by the tool built for it, and a failure stops the thread", async () => {
  const commands: (readonly string[])[] = [];
  let status = 0;
  const host = {
    lanes: ["local"],
    run: async (command: { readonly args: readonly string[] }) => {
      commands.push(command.args);
      return command.args[0] === "build" ? 0 : status;
    },
  };
  const never = () => Promise.reject(new Error("not used"));
  const paths = { repositoryRoot: "repo", harnessRoot: "harness" } as WorkflowPaths;
  const goalHost = new ProcessGoalHost(paths, host, never, never, () => {});
  const request = { label: "instrument", app: "app", library: "Core.dll", output: "m.json" };
  await goalHost.prepareInstrument().catch(() => {}); // Nothing is built here to identify.
  await goalHost.instrument(request);
  const tool = join("harness", "parity", "src", "Parity.ModelReach");
  equal(commands[0]![1], join(tool, "Parity.ModelReach.csproj"));
  deepStrictEqual(commands[1], [
    join(tool, "bin", "Release", "net10.0", "Parity.ModelReach.dll"),
    ...["--app", "app", "--library", "Core.dll", "--output", "m.json"],
  ]);
  status = 3;
  await rejects(goalHost.instrument(request), /instrument exited with 3/);
});

test("the methods that a test project runs are noted in a copy of it", async () => {
  const root = scratch("workflow-goal-reach-");
  const built = join(root, "tests", "Unit", "bin", "Release", "net10.0");
  mkdirSync(built, { recursive: true });
  writeFileSync(join(built, "Unit.dll"), "tests");
  const target = ".NETCoreApp,Version=v10.0";
  const listed = { "Unit/1.0.0": { runtime: { "Unit.dll": {} } } };
  writeFileSync(
    join(built, "Unit.deps.json"),
    JSON.stringify({ runtimeTarget: { name: target }, targets: { [target]: listed }, libraries: {} }),
  );
  const commands: (readonly string[])[] = [];
  let failures = 0;
  const host = {
    lanes: ["local"],
    run: async ({ args }: { readonly args: readonly string[] }) => {
      commands.push(args);
      const copy = `${built}-reach`;
      if (args.includes("--app")) {
        equal(args[args.indexOf("--app") + 1], copy);
        const methods = ["Load", "Save"].map((name, id) => ({
          ...{ id, type: "Model", name, signature: "()", accessor: false },
        }));
        const list = { schemaVersion: 2, library: "Core.dll", methods };
        writeFileSync(args[args.indexOf("--output") + 1]!, JSON.stringify(list));
        return 0;
      }
      equal(args[1], join(copy, "Unit.dll"));
      // A program loads only what this file lists, so the probe has to be there.
      const dependencies = JSON.parse(readFileSync(join(copy, "Unit.deps.json"), "utf8"));
      const probe = "Parity.ReachProbe/1.0.0";
      deepStrictEqual(Object.keys(dependencies.targets[target]), ["Unit/1.0.0", probe]);
      deepStrictEqual(Object.keys(dependencies.libraries), [probe]);
      mkdirSync(join(copy, "reach"), { recursive: true });
      writeFileSync(join(copy, "reach", "1.txt"), "0\n1\n");
      return failures-- > 0 ? 1 : 0;
    },
  };
  const never = () => Promise.reject(new Error("not used"));
  const paths = { harnessRoot: "harness" } as WorkflowPaths;
  const goalHost = new ProcessGoalHost(paths, host, never, never, () => {});
  const reached = (instrumented: string | null) =>
    goalHost.reached({
      ...{ label: "reach", source: root, project: "tests/Unit/Unit.csproj" },
      ...{ library: "Core.dll", instrumented, folder: root },
    });
  // Without the library the project says nothing about the goal.
  deepStrictEqual([await reached(null), commands.length], [[], 0]);
  writeFileSync(join(built, "Core.dll"), "library");
  failures = 1;
  // The first line of the notes is the command, whatever it looks like.
  deepStrictEqual(await reached("Core.dll"), ["Model.Save()"]);
  equal(commands.length, 3);
  deepStrictEqual(readdirSync(dirname(built)), ["net10.0"]);
  await reached(null);
  equal(commands[3]![commands[3]!.indexOf("--library") + 1], "Unit.dll");
  failures = 9;
  await rejects(reached("Core.dll"), /pass, but not when their methods are noted/);
});

test("the methods of the built app are asked of the tool", async () => {
  const root = scratch("workflow-goal-methods-");
  const output = join(root, "lists", "methods.json");
  const methods = [{ file: "Core.dll", method: "Model.Load()", isWindow: false }];
  const host = {
    lanes: ["local"],
    run: async ({ args }: { readonly args: readonly string[] }) => {
      deepStrictEqual(args.slice(1), [output, "Core.dll", "App.exe"]);
      if (args[0]!.includes("elsewhere")) return 3;
      writeFileSync(output, JSON.stringify({ schemaVersion: 1, methods }));
      return 0;
    },
  };
  const never = () => Promise.reject(new Error("not used"));
  const listed = (harnessRoot: string) =>
    new ProcessGoalHost({ harnessRoot } as WorkflowPaths, host, never, never, () => {}).methods({
      ...{ label: "methods", files: ["Core.dll", "App.exe"], output },
    });
  deepStrictEqual(await listed("harness"), methods);
  await rejects(listed("elsewhere"), /methods exited with 3/);
});

test("the model is measured with what the goal forbids, and hidden uses count", async () => {
  const root = scratch("workflow-goal-measure-");
  const output = join(root, "model.json");
  const kinds = ["reference", "late-bound", "untyped", "interface"] as const;
  let args: readonly string[] = [];
  const host = {
    lanes: ["local"],
    run: (command: { readonly args: readonly string[] }) => {
      args = command.args;
      const findings = kinds.map((kind) => ({ type: "Model", member: "M", kind, target: "T" }));
      writeFileSync(
        output,
        JSON.stringify({
          ...{ schemaVersion: 1, root: "Model", targetFramework: ".NETStandard,Version=v2.0" },
          ...{ assemblies: ["Core"], types: ["Model"], findings, implementers: [] },
        }),
      );
      return Promise.resolve(1);
    },
  };
  const never = () => Promise.reject(new Error("not used"));
  const paths = { harnessRoot: "harness" } as WorkflowPaths;
  const goal = fixtureGoal;
  writeFileSync(join(root, goal.measure.assembly), "");
  const goalHost = new ProcessGoalHost(paths, host, never, never, () => {});
  const report = await goalHost.closure({ label: "measure", goal, app: root, output });
  ok(typeof report !== "string");
  equal(assessReport(goal, "c", report, output).uses, kinds.length);
  deepStrictEqual(args.slice(args.indexOf("--forbid"), args.indexOf("--output")), [
    ...["--forbid", "System.Xml"],
  ]);
});

test("a step stored in the words of the first measure is read in those of any", () => {
  const { leftBefore, leftAfter, ...rest } = entry();
  const old = { ...rest, usesBefore: leftBefore, usesAfter: leftAfter };
  deepStrictEqual(GoalHistoryEntrySchema.parse(old), entry());
});

test("tests pass only in a run that is clean from start to end", async () => {
  deepStrictEqual(await testRuns([]), { outcome: { passed: true, tests: 2, names: [] }, runs: 1 });
  deepStrictEqual(await testRuns(["A"], []), { outcome: { passed: true, tests: 2, names: [] }, runs: 2 });
  for (const runs of [
    [["A"], "crash", "crash"],
    ["crash", ["A"], ["A"]],
    [["A"], ["B"], ["A"]],
    ["exit", ["A"], "crash"],
  ] as const) {
    const { outcome } = await testRuns(...runs);
    equal(outcome.passed, false, JSON.stringify(runs));
  }
  const hung = await testRuns("hang", "hang");
  match(JSON.stringify(hung.outcome), /"B: did not finish: it crashed or was stopped after 15min"/);
  const both = await testRuns(["A", "B"], ["A"]);
  deepStrictEqual(both.outcome, { passed: false, stage: "tests", names: ["A"], failures: ["A: no message"] });
});

test("an added line that names a folder of the machine is found however it is written", () => {
  const patch = [
    "+++ b/Core/A.cs",
    "+// see C:\\Users\\someone\\AppData",
    '+string path = "c:\\\\Users\\\\someone\\\\x";',
    '+<Import Project="C:/Users/someone/x" />',
    "-// C:\\Users\\someone\\old",
    "+// C:\\Users\\other",
  ].join("\n");
  equal(privateLines(patch, ["C:\\Users\\someone", "/"]).length, 3);
});

test("a changed source file gets Windows line endings back, unless it had others, and keeps its bytes", () => {
  const root = scratch("workflow-goal-lines-");
  mkdirSync(join(root, "Core"));
  const write = (name: string, bytes: Buffer | string) =>
    writeFileSync(join(root, "Core", name), bytes);
  write("mixed.cs", "a\r\nb\nc\n");
  write("unix.cs", "a\r\nb\n");
  write("mark.cs", "a\n");
  write("page.cs", Buffer.from([0xe9, 0x0a]));
  write("notes.txt", "a\n");
  const before: Record<string, string> = {
    "Core/mixed.cs": "a\r\n",
    "Core/unix.cs": "a\n",
    "Core/mark.cs": "\ufeffa\r\n",
  };
  restoreLineEndings(
    root,
    ["mixed.cs", "unix.cs", "mark.cs", "page.cs", "notes.txt", "gone.cs"].map(
      (name) => `Core/${name}`,
    ),
    (path) => before[path] ?? null,
  );
  const read = (name: string) => readFileSync(join(root, "Core", name));
  equal(read("mixed.cs").toString(), "a\r\nb\r\nc\r\n");
  equal(read("unix.cs").toString(), "a\nb\n");
  equal(read("mark.cs").toString(), "\ufeffa\r\n");
  deepStrictEqual([...read("page.cs")], [0xe9, 0x0d, 0x0a]);
  equal(read("notes.txt").toString(), "a\n");
});

test("two saves compare by content: generated IDs are numbered, everything else counts", () => {
  const save = (id: string, name = "Ann") =>
    `\ufeff<c><id>${id}</id>\r\n<ref>${id}</ref><name>${name}</name></c>`;
  const [one, two] = [
    "11111111-2222-3333-4444-555555555555",
    "AAAAAAAA-bbbb-cccc-dddd-eeeeeeeeeeee",
  ];
  equal(normalSave(save(one)), normalSave(save(two)));
  ok(normalSave(save(one)) !== normalSave(save(one, "Bob")));
  ok(normalSave(save(one)) !== normalSave(save(one).replace(`<ref>${one}`, `<ref>${two}`)));
});

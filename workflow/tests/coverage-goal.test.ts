import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { CaptureResult } from "../../contracts/generated/typescript/parity-capture-results.js";
import type { PlannedCase } from "../src/cases/case-plan.js";
import {
  coverageFolder,
  coverageGoalSha256,
  CoverageGoalSchema,
  readCoverageGoal,
  wasMet,
  type CoverageGoal,
} from "../src/coverage/coverage-goal.js";
import type { CoverageReport } from "../src/coverage/coverage-report.js";
import {
  CoverageService,
  type CoverageHost,
  type CoverageInput,
} from "../src/coverage/coverage-service.js";
import { methodCoverage, readMethodRuns } from "../src/coverage/method-runs.js";
import { screenCoverage } from "../src/coverage/screen-coverage.js";
import { goalsFolder } from "../src/goal/goal-file.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import type { CoverageManifest } from "../src/inventory/coverage-manifest-document.js";
import { readRunObservation } from "../src/inventory/run-observations.js";
import { parseArguments } from "../src/options/arguments.js";
import { resolveRunOptions, type RunOptions } from "../src/options/run-options.js";
import type { LevelCaptureRequest } from "../src/widening/level-capture.js";
import {
  formTree,
  inventory,
  scope,
  scratch,
  writeRun,
  type CaseSpec,
} from "./inventory-fixtures.js";

const checkout = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const goal: CoverageGoal = CoverageGoalSchema.parse({
  schemaVersion: 1,
  name: "coverage",
  title: "Compare everything",
  objective: "Cases compare the app.",
  library: "Core.dll",
  atLeast: { controls: 0, actions: 50, messages: 50, methods: 50, characters: 100 },
  targetsPerThread: 10,
  setAside: [{ methods: "^Print$", reason: "no case prints" }],
  blindSpots: ["Printing is not compared."],
});

const methodList = {
  schemaVersion: 1 as const,
  library: "Core.dll",
  fieldAccessors: 5,
  methods: ["Load", "Save", "Print", "get_Cost"].map((name, id) => ({
    id,
    type: "Chummer.Gear",
    name,
    signature: "()",
  })),
};

/** A case that shows the gear pages, one after the other, and then presses the add button. */
const shown = formTree("Skills", null, [["cmdAdd", 4]]);
const pages = (name: string): CaseSpec => ({
  case: name,
  actions: [
    { action: "capture:lifestyle", outcome: "performed" },
    { action: "selectTab:Armor", outcome: "performed" },
    { action: "capture:armor", outcome: "performed" },
    { action: "selectTab:Skills", outcome: "performed" },
    { action: "capture:skills", outcome: "performed" },
    { action: "click:cmdAdd", outcome: "performed" },
    { action: "capture:added", outcome: "performed" },
  ],
  captures: [
    { capture: "lifestyle", outcome: "performed", tree: formTree("Street Gear", "Lifestyle") },
    { capture: "armor", outcome: "performed", tree: formTree("Street Gear", "Armor") },
    { capture: "skills", outcome: "performed", tree: shown },
    { capture: "added", outcome: "performed", tree: shown },
  ],
});

/** The run's comparison: every capture matches but the ones named `<case>/<capture>`. */
function writeResults(folder: string, cases: readonly CaseSpec[], differing: readonly string[]) {
  const results = cases.flatMap((item) =>
    item.captures.map(
      ({ capture }) =>
        ({
          case: item.case,
          capture,
          characterFile: "a.chum",
          mode: "build",
          difference: 0,
          passed: !differing.includes(`${item.case}/${capture}`),
          reason: "within-threshold",
        }) satisfies CaptureResult,
    ),
  );
  const document = { runId: basename(folder), threshold: 0, results };
  writeFileSync(join(folder, "results.json"), JSON.stringify(document));
  // The example's coverage holds a failure of its own.
  const path = join(folder, "coverage.json");
  const coverage = JSON.parse(readFileSync(path, "utf8")) as {
    cases: { sides: { failures: unknown[]; startupFailure?: string }[] }[];
  };
  for (const side of coverage.cases.flatMap((item) => item.sides)) {
    side.failures = [];
    delete side.startupFailure;
  }
  writeFileSync(path, JSON.stringify({ ...coverage, valid: true, invalidReasons: [] }));
}

function writeNotes(folder: string, file: string, command: string, methods: readonly number[]) {
  const reach = join(folder, "apps", "candidate", "reach");
  mkdirSync(reach, { recursive: true });
  writeFileSync(join(reach, file), [command, ...methods, ""].join("\r\n"));
}

const command = (name: string, side = "") =>
  `C:\\characters\\old\\app.exe "E:\\runs\\1\\characters\\${name}\\${side}a.chum"`;

/** A thread whose captures ran, with an app to instrument and a host that answers from a script. */
function fixture(names: readonly string[], differing: readonly string[] = []) {
  const root = scratch();
  const thread = join(root, "thread");
  mkdirSync(join(thread, "inventory"), { recursive: true });
  const fixturePath = join(root, "a.chum");
  writeFileSync(fixturePath, "<character/>");
  const suite = names.map(
    (name): PlannedCase => ({
      name,
      characterFile: "a.chum",
      fixturePath,
      mode: "build",
      actions: [],
      startupDelaySeconds: 1,
      settleMilliseconds: 1,
      captureFilter: null,
    }),
  );
  const cases = names.map(pages);
  const run = writeRun(root, "run-1", cases);
  writeResults(run, cases, differing);
  const manifest = buildCoverageManifest({
    inventory,
    scope,
    scopePath: scope.path,
    plan: cases.map((item) => ({
      name: item.case,
      mode: "build",
      captures: item.captures.map((capture) => capture.capture),
    })),
    runs: [readRunObservation(run)],
  });
  const write = (file: string, value: unknown) =>
    writeFileSync(join(thread, "inventory", file), JSON.stringify(value));
  write("source-inventory.json", inventory);
  write("coverage-manifest.json", manifest);
  const app = join(root, "app");
  mkdirSync(app);
  writeFileSync(join(app, "ChummerGenSR4.exe"), "app");
  writeFileSync(join(app, "Core.dll"), "library");

  const script = {
    /** The captures of an instrumented run that differ, and the characters saved otherwise. */
    differing: [] as string[],
    saved: "<character/>",
    methods: [0, 2, 3] as number[],
    tool: "tool-1",
    /** What the `n`-th run does before it starts. */
    before: undefined as ((n: number) => void) | undefined,
  };
  const captures: LevelCaptureRequest[] = [];
  const instrumented: string[] = [];
  const host: CoverageHost = {
    prepareInstrument: async () => script.tool,
    async instrument(request) {
      equal(readFileSync(join(request.app, request.library), "utf8"), "library");
      instrumented.push(request.app);
      writeFileSync(join(request.app, request.library), "instrumented");
      writeFileSync(request.output, JSON.stringify(methodList));
    },
    async capture(request) {
      captures.push(request);
      script.before?.(captures.length);
      const done = request.cases.map(pages);
      const folder = writeRun(root, `run-${captures.length + 1}`, done);
      writeResults(folder, done, script.differing);
      request.cases.forEach((name, index) => {
        writeNotes(folder, `${index}.txt`, command(name), script.methods);
        for (const side of ["canonical", "candidate"]) {
          mkdirSync(join(folder, "characters", name, side), { recursive: true });
          const text = side === "canonical" ? "<character/>" : script.saved;
          writeFileSync(join(folder, "characters", name, side, "a.chum"), text);
        }
      });
      return { status: 0, runFolder: folder };
    },
  };
  const folder = join(root, "coverage");
  const lines: string[] = [];
  const service = new CoverageService({
    host,
    folder,
    allCases: () => suite,
    now: () => new Date("2026-12-23T06:00:00Z"),
    log: (line) => lines.push(line),
  });
  const input: CoverageInput = {
    threadId: "wf-1",
    goal,
    options: { caseFile: "cases.json", settingsOverlay: null, threshold: null } as RunOptions,
    threadFolder: thread,
    app,
    source: "source-1",
    conditions: ["overlay-1"],
  };
  return {
    folder,
    captures,
    instrumented,
    script,
    lines,
    app,
    input,
    measure: (change: Partial<CoverageInput> = {}) => service.measure({ ...input, ...change }),
    report: () => JSON.parse(readFileSync(join(thread, "coverage.json"), "utf8")) as CoverageReport,
  };
}

const labels = (run: ReturnType<typeof fixture>) => run.captures.map((item) => item.label);

test("the cases that match count for the screens they show, the actions a later capture follows and the methods they run", async () => {
  const run = fixture(["build-a"]);
  const outcome = await run.measure();
  const report = run.report();
  equal(outcome.met, true, run.lines.join("\n"));
  deepStrictEqual(
    Object.values(outcome.measures).map(({ covered, total }) => [covered, total]),
    [
      [7, 10],
      // The button on a skill's row was never pressed.
      [3, 4],
      [0, 0],
      [2, 3],
      [1, 1],
    ],
  );
  deepStrictEqual(report.uncovered.actions, ["SkillControl.cmdImprove.Click"]);
  deepStrictEqual(report.uncovered.methods, ["Chummer.Gear.Save()"]);
  deepStrictEqual(report.notCounted.methods, [
    { reason: "no case prints", methods: ["Chummer.Gear.Print()"] },
  ]);
  deepStrictEqual(report.notCounted.controls, [
    {
      reason: "It has no window of its own that a capture could show, such as a menu item.",
      count: 1,
    },
    { reason: "opened by a button", count: 1 },
  ]);
  deepStrictEqual(report.notCounted.actions, [
    { reason: "lifecycle", count: 2 },
    { reason: "opened by a button", count: 1 },
  ]);
  equal(report.notCounted.fieldAccessors, 5);
  deepStrictEqual(report.notCounted.blindSpots, goal.blindSpots);

  // The thread's own app stays as it was; the copy is the one that ran, the saves use the app.
  equal(readFileSync(join(run.app, "Core.dll"), "utf8"), "library");
  deepStrictEqual(labels(run), ["coverage methods 1", "coverage saves"]);
  equal(run.captures[0]!.candidateExecutable, join(run.instrumented[0]!, "ChummerGenSR4.exe"));
  equal(run.captures[1]!.candidateExecutable, join(run.app, "ChummerGenSR4.exe"));
});

test("what a case does after its last matching capture is not compared", async () => {
  const late = ["build-a/added", "build-a/skills"];
  const run = fixture(["build-a"], late);
  run.script.differing = late;
  const { measures } = await run.measure();
  // The click and the last tab selection happened after the last capture that matched, and the
  // button was seen only in captures that differ.
  const { uncovered, casesWithoutMethods } = run.report();
  ok(uncovered.actions.includes("frmCreate.cmdAdd.Click"));
  ok(uncovered.actions.includes("frmCreate.tabCharacterTabs.SelectedIndexChanged"));
  ok(!uncovered.actions.includes("frmCreate.tabStreetGearTabs.SelectedIndexChanged"));
  ok(uncovered.controls.includes("frmCreate.cmdAdd"));
  // Nor do its methods count, since the case did not match as a whole.
  deepStrictEqual([measures.methods.covered, casesWithoutMethods], [0, ["build-a"]]);
  equal(existsSync(join(run.folder, "coverage-met.json")), false);
});

test("a capture that differed only because something disturbed it counts once the case matches when it runs again", async () => {
  const run = fixture(["build-a"], ["build-a/added", "build-a/skills"]);
  equal((await run.measure()).measures.actions.covered, 3);
});

test("a later thread runs only the cases that are new or did not match, unless the source changed", async () => {
  const names = Array.from({ length: 12 }, (_, index) => `build-a@case-${index + 1}`);
  const run = fixture(["build-a", ...names]);
  run.script.differing = ["build-a@case-3/armor"];
  await run.measure();
  deepStrictEqual(
    run.captures.map((item) => item.cases.length),
    // The case that differed ran again at once, live.
    [10, 1, 3, 1],
  );
  deepStrictEqual(run.report().casesWithoutMethods, ["build-a@case-3"]);
  run.script.differing = [];
  await run.measure();
  deepStrictEqual(
    run.captures.slice(4).map((item) => [item.label, item.cases]),
    [["coverage methods 1", ["build-a@case-3"]]],
  );
  equal(run.captures[1]!.options.canonicalCache, null);
  await run.measure();
  equal(run.captures.length, 5);
  await run.measure({ source: "source-2" });
  equal(run.captures.length, 8);
  // A changed overlay changes the screens, and another tool may number the methods otherwise.
  await run.measure({ conditions: ["overlay-2"] });
  equal(run.captures.length, 11);
  run.script.tool = "tool-2";
  await run.measure();
  equal(run.captures.length, 14);
});

test("a measurement that was stopped goes on after the cases it finished", async () => {
  const names = Array.from({ length: 12 }, (_, index) => `build-a@case-${index + 1}`);
  const run = fixture(["build-a", ...names]);
  run.script.before = (n) => {
    if (n === 2) throw new Error("stopped");
  };
  await rejects(run.measure(), /stopped/);
  await run.measure();
  deepStrictEqual(
    run.captures.slice(2).map((item) => item.cases.length),
    [3, 1],
  );
  equal(run.report().measures.methods.covered, 2);
});

test("an action whose own capture differs is not covered by a later screen that matches", async () => {
  const run = fixture(["build-a"], ["build-a/armor"]);
  run.script.differing = ["build-a/armor"];
  await run.measure();
  const { uncovered } = run.report();
  ok(uncovered.actions.includes("frmCreate.tabStreetGearTabs.SelectedIndexChanged"));
  ok(!uncovered.actions.includes("frmCreate.cmdAdd.Click"));

  // The capture right after the click is the one that counts, not the last of the case.
  const compared = (matches: boolean) =>
    new Map([
      [
        "build-a",
        [
          { capture: "added", actionIndex: 6, matches },
          { capture: "later", actionIndex: 9, matches: true },
        ],
      ],
    ]);
  const read = (file: string) =>
    JSON.parse(readFileSync(join(run.input.threadFolder, "inventory", file), "utf8")) as unknown;
  const actions = (matches: boolean) =>
    screenCoverage({
      inventory,
      manifest: read("coverage-manifest.json") as CoverageManifest,
      compared: compared(matches),
    }).actions.uncovered.includes("frmCreate.cmdAdd.Click");
  deepStrictEqual([actions(true), actions(false)], [false, true]);
});

test("a character the app saves otherwise than the original keeps the goal from being met", async () => {
  const run = fixture(["build-a"]);
  run.script.saved = "<character><karma/></character>";
  const outcome = await run.measure();
  deepStrictEqual([outcome.met, outcome.measures.characters.covered], [false, 0]);
  match(run.report().uncovered.characters[0]!.reason, /expected:\n<character\/>\nbut saved:/);
});

test("a goal stays met when the source changes, and not when the goal does", async () => {
  const run = fixture(["build-a"]);
  equal(wasMet(run.folder, goal), false);
  await run.measure();
  equal(wasMet(run.folder, goal), true);
  equal(wasMet(run.folder, { ...goal, atLeast: { ...goal.atLeast, controls: 99 } }), false);
});

test("the notes are read by the case in the app's command line, over every start of the app", async () => {
  const root = scratch();
  const cases = [pages("build-a"), pages("build-b")];
  const folder = writeRun(root, "run-1", cases);
  writeResults(folder, cases, ["build-b/armor"]);
  writeNotes(folder, "1.txt", command("build-a", "candidate\\"), [2, 1]);
  writeNotes(folder, "2.txt", command("build-a", "candidate\\"), [1, 7]);
  writeNotes(folder, "3.txt", command("build-b"), [9]);
  deepStrictEqual(
    readMethodRuns(folder).map((run) => [run.case, run.methods]),
    [["build-a", [1, 2, 7]]],
  );
  // An app that noted nothing is not the instrumented one, which must not read as "ran nothing".
  const silent = writeRun(root, "run-2", [pages("build-a")]);
  writeResults(silent, [pages("build-a")], []);
  await rejects(async () => readMethodRuns(silent), /noted no methods in/);
  writeNotes(silent, "1.txt", command("build-b"), [1]);
  deepStrictEqual(readMethodRuns(silent), []);
});

test("the methods set aside are the ones that only printing runs", () => {
  const real = readCoverageGoal(goalsFolder(checkout), "coverage");
  const named = (name: string) => ({ id: 0, type: "Chummer.Gear", name, signature: "()" });
  const names = ["Print", "PrintToStream", "get_PrintNotes", "Load"];
  const { setAside } = methodCoverage(
    { ...methodList, methods: names.map(named) },
    [],
    real.setAside,
  );
  deepStrictEqual(setAside[0]!.methods, ["Chummer.Gear.Print()", "Chummer.Gear.PrintToStream()"]);
});

test("--goal character-model waits for the coverage goal and discovers more, until a thread met it", () => {
  const root = scratch();
  const goals = goalsFolder(root);
  mkdirSync(goals, { recursive: true });
  for (const name of ["character-model", "coverage"]) {
    const text = readFileSync(join(goalsFolder(checkout), `${name}.json`), "utf8");
    writeFileSync(join(goals, `${name}.json`), text);
  }
  const start = parseArguments(["--goal", "character-model"]);
  if (start.kind !== "start") throw new Error("expected a start");
  const resolved = (profile = {}) =>
    resolveRunOptions(start.arguments, profile, { LOCALAPPDATA: root }, root);
  const due = resolved();
  equal(due.goal!.coverage!.name, "coverage");
  equal(due.discovery!.targets, 10);
  equal(resolved({ discovery: { targets: 4 } }).discovery!.targets, 4);

  for (const partial of [["--case", "a"], ["--threshold", "0.5"], ["--no-discovery"]]) {
    const other = parseArguments(["--goal", "character-model", ...partial]);
    if (other.kind !== "start") throw new Error("expected a start");
    throws(
      () => resolveRunOptions(other.arguments, {}, { LOCALAPPDATA: root }, root),
      new RegExp(`leave out ${partial[0]}`),
    );
  }

  const folder = coverageFolder(join(root, "out", "workflow"));
  mkdirSync(folder, { recursive: true });
  const record = (goalSha256: string) =>
    writeFileSync(
      join(folder, "coverage-met.json"),
      JSON.stringify({ goalSha256, thread: "wf-1", metUtc: "2026-12-23T06:00:00Z" }),
    );
  record("another goal's");
  equal(resolved().goal!.coverage!.name, "coverage");
  record(coverageGoalSha256(due.goal!.coverage!));
  equal(resolved().goal!.coverage, null);
  equal(resolved().discovery!.targets, 3);
});

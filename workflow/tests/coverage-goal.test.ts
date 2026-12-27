import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { CaptureResult } from "../../contracts/generated/typescript/parity-capture-results.js";
import type { PlannedCase } from "../src/cases/case-plan.js";
import { goalSha256, metGoalsFolder, recordMet } from "../src/goal/met-goal.js";
import { goalsReady } from "../src/goal/goals-here.js";
import {
  coverageFolder,
  Exceptions,
  readCoverageGoal,
  wasCompared,
  wasMet,
} from "../src/coverage/coverage-goal.js";
import { CoverageGoalSchema, type CoverageGoal } from "../src/goal/goal-file.js";
import type { ComparisonReport, CoverageReport } from "../src/coverage/coverage-report.js";
import {
  CoverageService,
  type ComparisonInput,
  type CoverageHost,
  type CoverageInput,
} from "../src/coverage/coverage-service.js";
import { DeclaredWaysSchema, keptWaysPath } from "../src/coverage/declared-ways.js";
import { readMethodRuns } from "../src/coverage/method-runs.js";
import { sharedMethods } from "../src/coverage/original-methods.js";
import { screenCoverage } from "../src/coverage/screen-coverage.js";
import { compiledSourcePaths, processGit } from "../src/diagnosis/source-snapshot.js";
import { goalsFolder } from "../src/goal/goal-file.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import type { CoverageManifest } from "../src/inventory/coverage-manifest-document.js";
import { readRunObservation } from "../src/inventory/run-observations.js";
import { buildSourceInventory } from "../src/inventory/source-inventory.js";
import { tooltipsIn } from "../src/inventory/tooltips.js";
import { workflowPaths } from "../src/paths.js";
import { readDocument } from "../src/steps/read-document.js";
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
  schemaVersion: 2,
  name: "coverage",
  title: "Compare everything",
  statements: [{ says: "Cases compare the app.", proof: "measure", kept: "ways" }],
  step: "discover",
  targetsPerThread: 10,
  notes: [],
  approved: { date: "2026-12-27", pullRequest: 1 },
  measure: {
    tool: "coverage",
    library: "Core.dll",
    measuredOn: "original",
    counts: {
      controls: "shown",
      actions: "done",
      messages: "shown",
      tooltips: "shown",
      methods: "ran",
      properties: "used",
      characters: "saved",
    },
    atLeast: {
      controls: 0,
      actions: 50,
      messages: 0,
      tooltips: 0,
      methods: 50,
      properties: 50,
      characters: 100,
    },
    exceptions: [
      { reason: "a tool for developers", controls: "^frmMain\\.mnuFile$", methods: "\\.Print\\(" },
    ],
    blindSpots: ["Printing is not compared."],
  },
});

const methodList = {
  schemaVersion: 2 as const,
  library: "Core.dll",
  methods: ["Load", "Save", "Print", "get_Cost", "get_Name", "set_Name"].map((name, id) => ({
    id,
    type: "Chummer.Gear",
    name,
    signature: "()",
    accessor: name.endsWith("_Name"),
  })),
};

/**
 * The original's methods: the library's under other numbers, one of them with another parameter
 * type, one that the library lacks, and without the last of the library's.
 */
const originalList = {
  schemaVersion: 2 as const,
  library: "ChummerGenSR4.exe",
  methods: [
    { id: 10, type: "Chummer.frmMain", name: "Show", signature: "()", accessor: false },
    ...methodList.methods.slice(0, -1).map((item) => ({
      ...item,
      id: item.id + 20,
      signature: item.name === "Load" ? "(TreeNode)" : item.signature,
    })),
  ],
};

/**
 * The examples' inventory with a tooltip and messages: one that three buttons show, one without a
 * text, and those of the row's button.
 */
const app = structuredClone(inventory);
for (const item of app.classes) {
  const prompt = (id: string, text: string | null) => ({ id, text, keys: [], ambiguous: false });
  item.tooltips = item.name === "frmCreate" ? ["cmdAdd"] : [];
  for (const interaction of item.interactions) {
    if (interaction.event !== "Click") continue;
    interaction.prompts = [prompt("Message_Sure", "Are you sure?")];
    if (item.name === "frmSelectGear") interaction.prompts.push(prompt("strText", null));
    if (item.name === "SkillControl") {
      const maybe = { ...prompt("Message_Maybe", "Maybe?"), ambiguous: true };
      interaction.prompts.push(prompt("Message_Karma", "Not enough Karma."), maybe);
    }
  }
}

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
function fixture(
  names: readonly string[],
  differing: readonly string[] = [],
  actions: PlannedCase["actions"] = [],
) {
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
      actions,
      startupDelaySeconds: 1,
      settleMilliseconds: 1,
      captureFilter: null,
    }),
  );
  const cases = names.map(pages);
  const run = writeRun(root, "run-1", cases);
  writeResults(run, cases, differing);
  // The thread's captures ran the original's counting copy, which noted its methods.
  names.forEach((name, index) => writeNotes(run, `${index}.txt`, command(name), [10, 20, 22, 23, 24]));
  const manifest = buildCoverageManifest({
    inventory: app,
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
  write("source-inventory.json", app);
  write("coverage-manifest.json", manifest);
  const appFolder = join(root, "app");
  mkdirSync(appFolder);
  writeFileSync(join(appFolder, "ChummerGenSR4.exe"), "app");
  writeFileSync(join(appFolder, "Core.dll"), "library");
  writeFileSync(join(root, "original-methods.json"), JSON.stringify(originalList));
  writeFileSync(join(root, "library-methods.json"), JSON.stringify(methodList));

  const script = {
    /** The captures of an instrumented run that differ, and the characters saved otherwise. */
    differing: [] as string[],
    saved: "<character/>",
    methods: [20, 22, 23, 24] as number[],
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
    readGoal: () => goal,
    allCases: () => suite,
    now: () => new Date("2026-12-23T06:00:00Z"),
    log: (line) => lines.push(line),
  });
  const input: CoverageInput = {
    threadId: "wf-1",
    goal,
    options: { caseFile: "cases.json", settingsOverlay: null, threshold: null } as RunOptions,
    threadFolder: thread,
    app: appFolder,
    conditions: ["overlay-1"],
  };
  return {
    folder,
    captures,
    instrumented,
    script,
    lines,
    app: appFolder,
    input,
    measure: (change: Partial<CoverageInput> = {}) => service.measure({ ...input, ...change }),
    compare: (change: Partial<ComparisonInput> = {}) =>
      service.compare({ ...input, source: "source-1", ...change }),
    compared: () =>
      JSON.parse(readFileSync(join(thread, "compared.json"), "utf8")) as ComparisonReport,
    report: () => JSON.parse(readFileSync(join(thread, "coverage.json"), "utf8")) as CoverageReport,
  };
}

const labels = (run: ReturnType<typeof fixture>) => run.captures.map((item) => item.label);

test("on the original alone the cases count for the screens they show, the actions a later capture follows and the methods they run", async () => {
  const run = fixture(["build-a"]);
  const outcome = await run.measure();
  const report = run.report();
  equal(outcome.met, true, run.lines.join("\n"));
  deepStrictEqual(
    Object.values(outcome.measures).map((item) => [item?.covered, item?.total]),
    [
      [7, 11],
      // The form's loading counts, since a capture shows the form.
      [4, 7],
      [0, 4],
      [0, 1],
      [2, 3],
      // The original has no setter of the name, so the next goal counts that one.
      [1, 1],
      [1, 1],
    ],
  );
  deepStrictEqual(report.uncovered.actions, [
    // The button on a skill's row was never pressed.
    "SkillControl.cmdImprove.Click",
    "frmMain.(self).MdiChildActivate",
    "frmSelectGear.cmdOK.Click",
  ]);
  const all = ["Are you sure?", "strText", "Not enough Karma.", "Maybe?"];
  deepStrictEqual([...report.uncovered.messages].sort(), [...all].sort());
  deepStrictEqual(report.uncovered.tooltips, ["frmCreate.cmdAdd"]);
  deepStrictEqual(report.uncovered.methods, ["Chummer.Gear.Save()"]);
  deepStrictEqual(report.uncovered.properties, []);
  deepStrictEqual(report.onlyInBuild, { methods: [], properties: ["Chummer.Gear.set_Name()"] });
  ok(report.uncovered.controls.includes("frmSelectGear.cmdOK"));
  // What no case can reach yet stays counted; it is only named apart.
  deepStrictEqual(report.outOfReach.controls, [
    { reason: "opened by a button", count: 1, items: ["frmSelectGear.cmdOK"] },
  ]);
  deepStrictEqual(report.outOfReach.actions, [
    { reason: "lifecycle", count: 1, items: ["frmMain.(self).MdiChildActivate"] },
    { reason: "opened by a button", count: 1, items: ["frmSelectGear.cmdOK.Click"] },
  ]);
  // Two buttons that a case can press show the first; the row's also shows the third.
  deepStrictEqual(report.outOfReach.messages.flatMap((group) => group.items).sort(), [
    "Maybe?",
    "strText",
  ]);
  deepStrictEqual(report.outOfReach.tooltips, []);
  // A case can reach it, so it counts, and nothing has shown it yet.
  deepStrictEqual(
    [outcome.measures.tooltips?.covered, outcome.measures.tooltips?.total],
    [0, 1],
  );
  deepStrictEqual(report.exceptions, [
    { measure: "controls", reason: "a tool for developers", items: ["frmMain.mnuFile"] },
    { measure: "methods", reason: "a tool for developers", items: ["Chummer.Gear.Print()"] },
  ]);
  deepStrictEqual(report.blindSpots, goal.measure.blindSpots);

  // The thread's captures say it all: only the test characters are saved, and no build runs.
  deepStrictEqual([labels(run), run.instrumented], [["coverage saves"], []]);
  equal(run.captures[0]!.candidateExecutable, join(run.app, "ChummerGenSR4.exe"));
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
  ok(uncovered.actions.includes("frmCreate.tabAllPages.SelectedIndexChanged"));
  ok(!uncovered.actions.includes("frmCreate.tabStreetGearTabs.SelectedIndexChanged"));
  ok(uncovered.controls.includes("frmCreate.cmdAdd"));
  // Nor do its methods count, since the case did not match as a whole.
  deepStrictEqual([measures.methods.covered, casesWithoutMethods], [0, ["build-a"]]);
  equal(existsSync(join(run.folder, "coverage-met.json")), false);
});

test("a capture that differed only because something disturbed it counts once the case matches when it runs again", async () => {
  const run = fixture(["build-a"], ["build-a/added", "build-a/skills"]);
  equal((await run.measure()).measures.actions.covered, 4);
});

test("a case that did not show the same twice runs once more, both sides live, and then counts", async () => {
  const names = Array.from({ length: 12 }, (_, index) => `build-a@case-${index + 1}`);
  const odd = names.map((name) => `${name}/armor`);
  const run = fixture(["build-a", ...names], odd);
  run.script.differing = ["build-a@case-3/armor"];
  await run.measure();
  deepStrictEqual(
    run.captures.map((item) => [item.cases.length, item.options.canonicalCache]),
    [
      [10, null],
      [2, null],
      [1, null],
    ],
  );
  deepStrictEqual(run.report().casesWithoutMethods, ["build-a@case-3"]);
  run.script.differing = [];
  await run.measure();
  deepStrictEqual(run.captures[3]!.cases, ["build-a@case-3"]);
  await run.measure();
  equal(run.captures.length, 4);
  // Another overlay changes the screens. The thread's captures were taken under it.
  await run.measure({ conditions: ["overlay-2"] });
  deepStrictEqual(labels(run).slice(4), [
    "coverage methods 1 again",
    "coverage methods 2 again",
    "coverage saves",
  ]);
});

test("the build is compared in every case, and a later thread runs only what was not alike", async () => {
  const names = Array.from({ length: 12 }, (_, index) => `build-a@case-${index + 1}`);
  const run = fixture(["build-a", ...names]);
  await rejects(run.compare(), /original-methods\.json is missing/);
  await run.measure();
  run.captures.length = 0;
  // In the build the numbers are the library's own, and the last one is new there.
  run.script.methods = [0, 5];
  run.script.differing = ["build-a@case-3/armor"];
  match((await run.compare())!, /^held until .*: 1 of 13 cases differ, 0 of 1 characters/);
  deepStrictEqual(
    run.captures.map((item) => item.cases.length),
    // The case that differed ran again at once, live.
    [10, 1, 3, 1],
  );
  equal(run.captures[1]!.options.canonicalCache, null);
  deepStrictEqual(run.compared().differing, ["build-a@case-3"]);
  equal(wasCompared(run.folder, goal), false);
  // The thread's own app stays as it was; the copy is the one that ran, the saves use the app.
  equal(readFileSync(join(run.app, "Core.dll"), "utf8"), "library");
  equal(run.captures[0]!.candidateExecutable, join(run.instrumented[0]!, "ChummerGenSR4.exe"));
  equal(run.captures[3]!.candidateExecutable, join(run.app, "ChummerGenSR4.exe"));

  run.script.differing = [];
  equal(await run.compare(), null);
  deepStrictEqual(run.captures[4]!.cases, ["build-a@case-3"]);
  equal(run.captures.length, 5);
  equal(wasCompared(run.folder, goal), true);
  equal(wasCompared(run.folder, { ...goal, title: "Another" }), false);
  // A changed source runs every case again.
  await run.compare({ source: "source-2" });
  equal(run.captures.length, 8);
});

test("a comparison that was stopped goes on after the cases it finished", async () => {
  const names = Array.from({ length: 12 }, (_, index) => `build-a@case-${index + 1}`);
  const run = fixture(["build-a", ...names]);
  await run.measure();
  run.captures.length = 0;
  run.script.methods = [5];
  run.script.before = (n) => {
    if (n === 2) throw new Error("stopped");
  };
  await rejects(run.compare(), /stopped/);
  equal(await run.compare(), null);
  deepStrictEqual(
    run.captures.slice(2).map((item) => item.cases.length),
    [3, 1],
  );
});

test("what only the build has must run there, and its characters be saved like the original's", async () => {
  const run = fixture(["build-a"]);
  await run.measure();
  run.script.methods = [0];
  run.script.saved = "<character><karma/></character>";
  match((await run.compare())!, /0 of 1 cases differ, 1 of 1 characters .* 1 methods that only/);
  const { notRun, characters } = run.compared();
  deepStrictEqual(notRun, ["Chummer.Gear.set_Name()"]);
  match(characters[0]!.reason, /expected:\n<character\/>\nbut saved:/);
});

test("a method is found in the original by its name when only its parameters changed, never by a guess", () => {
  const method = (id: number, name: string, signature: string) => ({
    id,
    type: "T",
    name,
    signature,
    accessor: false,
  });
  const list = (...methods: ReturnType<typeof method>[]) => ({
    schemaVersion: 2 as const,
    library: "l",
    methods,
  });
  const { shared, added } = sharedMethods(
    list(method(0, "A", "(X)"), method(1, "B", "(X)"), method(2, "B", "()"), method(3, "C", "(X)"), method(4, "C", "(Y)")),
    list(method(5, "A", "(Y)"), method(6, "B", "()"), method(7, "C", "(Z)")),
  );
  deepStrictEqual(
    shared.methods.map((item) => [item.id, item.name, item.signature]),
    [
      [5, "A", "(X)"],
      [6, "B", "()"],
    ],
  );
  // One of two changed overloads, and one beside the overload that stayed, could be either.
  deepStrictEqual(added.methods.map((item) => item.id), [1, 3, 4]);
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
      inventory: app,
      goal: goal.measure,
      manifest: read("coverage-manifest.json") as CoverageManifest,
      compared: compared(matches),
    }).actions.uncovered.includes("frmCreate.cmdAdd.Click");
  deepStrictEqual([actions(true), actions(false)], [false, true]);
});

test("a message the discovery does not aim at is out of reach, one of a left out action is listed", async () => {
  const run = fixture(["build-a"]);
  await run.measure();
  const manifest = JSON.parse(
    readFileSync(join(run.input.threadFolder, "inventory", "coverage-manifest.json"), "utf8"),
  ) as CoverageManifest;
  const measured = (actions: string, change: (item: (typeof app.classes)[number]) => void) => {
    const changed = structuredClone(app);
    changed.classes.forEach(change);
    const exceptions = [{ reason: "left out", actions }];
    const compared = new Map<string, never>();
    return screenCoverage({ inventory: changed, manifest, compared, goal: { exceptions } });
  };
  const reasonOf = ({ messages }: ReturnType<typeof measured>, text: string) =>
    messages.outOfReach.find((group) => group.items.includes(text))?.reason;

  // Without the row's button only buttons with one message are left that a case can press.
  const single = measured("^SkillControl\\.cmdImprove\\.Click$", () => {});
  match(reasonOf(single, "Are you sure?") ?? "", /counts as done without it/);
  deepStrictEqual([...single.exceptions.messages.found], [
    ["left out", ["Not enough Karma.", "Maybe?"]],
  ]);
  const dialog = measured("^nothing$", (item) => {
    if (item.name !== "SkillControl") return;
    for (const interaction of item.interactions) interaction.opens = ["frmSelectGear"];
  });
  // The discovery aims at it, also when it may come after the dialog.
  equal(reasonOf(dialog, "Not enough Karma."), undefined);
  match(reasonOf(dialog, "Maybe?") ?? "", /for sure/);

  const older = (item: (typeof app.classes)[number]) => void delete item.tooltips;
  equal(measured("^nothing$", older).tooltips.uncovered.length, app.classes.length);

  // A thread that began before the goal's format changed is measured with the goal as it is now.
  const { measure: _, ...before } = goal;
  const { goal: name, measures } = await run.measure({ goal: before as CoverageGoal });
  deepStrictEqual([name, measures.messages.total], [goal.name, 4]);
});

test("a character the original does not save twice alike keeps the goal from being met", async () => {
  const run = fixture(["build-a"]);
  run.script.saved = "<character><karma/></character>";
  const outcome = await run.measure();
  deepStrictEqual([outcome.met, outcome.measures.characters.covered], [false, 0]);
  match(run.report().uncovered.characters[0]!.reason, /expected:\n<character\/>\nbut saved:/);
});

test("a met goal declares a case for each item, and is not met while a case uses what is gone", async () => {
  const run = fixture(["build-a", "build-b"]);
  equal((await run.measure()).met, true);
  const ways = readDocument(keptWaysPath(run.folder, goal), DeclaredWaysSchema);
  equal(ways.goal, "coverage");
  const { reaches } = ways.cases["build-a"]!;
  const report = run.report();
  equal(reaches.controls?.length, report.measures.controls.covered);
  equal(reaches.actions?.length, report.measures.actions.covered);
  deepStrictEqual(reaches.properties, ["Chummer.Gear.get_Name()"]);
  // One case is enough for an item; a test character is reached by its own case.
  deepStrictEqual(ways.cases["build-b"]!.reaches, { characters: ["build-b"] });

  const gone = fixture(["build-a"], [], [{ type: "click", control: "cmdGone" }]);
  equal((await gone.measure()).met, false);
  equal(existsSync(keptWaysPath(gone.folder, goal)), false);
  match(gone.lines.join("\n"), /its ways do not keep it.*\n.*uses cmdGone/);
});

test("a goal stays met when the source changes, and not when the goal does", async () => {
  const run = fixture(["build-a"]);
  equal(wasMet(run.folder, goal), false);
  await run.measure();
  equal(wasMet(run.folder, goal), true);
  equal(wasMet(run.folder, {
    ...goal,
    measure: { ...goal.measure, atLeast: { ...goal.measure.atLeast, controls: 99 } },
  }), false);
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

test("the goal asks for everything but what a person agreed to leave out, which the source has", () => {
  const real = readCoverageGoal(checkout, "coverage");
  deepStrictEqual([...new Set(Object.values(real.measure.atLeast))], [100]);
  const source = buildSourceInventory(
    checkout,
    compiledSourcePaths(checkout, processGit(checkout)),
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

test("a control's tooltip counts once, and a tree whose nodes get one", () => {
  const code = `class frmA {
    void Load() {
      tipTooltip.SetToolTip(lblSource, "a"); // tip.SetToolTip(lblOld, "b");
      this.tip.SetToolTip(this.lblSource, Read(1, 2));
      tip.SetToolTip(objRow.imgNotes, "c");
      treItems.SelectedNode.ToolTipText = objItem.Notes;
      objNode.ToolTipText = objItem.Notes;
      if (treItems.SelectedNode.ToolTipText == "") return;
    }
  }`;
  const declared = new Set(["lblSource", "lblOld", "treItems"]);
  deepStrictEqual(tooltipsIn("a.cs", code, declared), ["lblSource", "treItems.nodes"]);
});

test("a goal of discoveries can be worked on by itself, and a goal waits for any other", () => {
  const root = scratch();
  const goals = goalsFolder(root);
  mkdirSync(goals, { recursive: true });
  const read = (name: string) => JSON.parse(readFileSync(join(goalsFolder(checkout), `${name}.json`), "utf8")) as Record<string, unknown>;
  const write = (goal: Record<string, unknown>) => writeFileSync(join(goals, `${String(goal["name"])}.json`), JSON.stringify(goal));
  const model = read("character-model");
  write(read("coverage"));
  write(model);
  write({ ...model, name: "later", after: "character-model" });
  const resolved = (name: string) => {
    const start = parseArguments(["--goal", name]);
    if (start.kind !== "start") throw new Error("expected a start");
    return resolveRunOptions(start.arguments, {}, { LOCALAPPDATA: root }, root).goal!;
  };
  const paths = workflowPaths(root, root);
  const covering = resolved("coverage");
  deepStrictEqual([covering.file.name, covering.coverage?.name, covering.comparison], ["coverage", "coverage", null]);
  throws(() => resolved("later"), /later waits for the goal character-model/);
  deepStrictEqual(goalsReady(paths), ["coverage"]);

  recordMet(coverageFolder(paths.workflowFolder), covering.file, "wf-1", new Date(0));
  deepStrictEqual(goalsReady(paths), ["character-model"]);
  recordMet(metGoalsFolder(paths.workflowFolder), resolved("character-model").file, "wf-2", new Date(0));
  deepStrictEqual(goalsReady(paths), ["later"]);
  deepStrictEqual([resolved("later").coverage, resolved("later").comparison], [null, null]);

  // Of several that are ready the one a person approved first comes first.
  const statements = [{ says: "The model is clean.", proof: "measure", kept: "measure" }];
  const alone = { ...model, after: undefined, statements };
  write({ ...alone, name: "a", approved: { date: "2027-01-02", pullRequest: 1 } });
  write({ ...alone, name: "b", approved: { date: "2027-01-01", pullRequest: 10 } });
  write({ ...alone, name: "c", approved: { date: "2027-01-01", pullRequest: 9 } });
  deepStrictEqual(goalsReady(paths), ["later", "c", "b", "a"]);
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
  record(goalSha256(due.goal!.coverage!));
  equal(resolved().goal!.coverage, null);
  equal(resolved().discovery!.targets, 3);
  // The build is compared in every case before a step, until a thread found it like the original.
  equal(resolved().goal!.comparison!.name, "coverage");
  const part = parseArguments(["--goal", "character-model", "--case", "a"]);
  if (part.kind !== "start") throw new Error("expected a start");
  const parted = () => resolveRunOptions(part.arguments, {}, { LOCALAPPDATA: root }, root);
  throws(parted, /leave out --case/);
  const alone = parseArguments(["--goal", "character-model", "--no-discovery"]);
  if (alone.kind !== "start") throw new Error("expected a start");
  const options = resolveRunOptions(alone.arguments, {}, { LOCALAPPDATA: root }, root);
  equal(options.goal!.comparison!.name, "coverage");
  equal(options.discovery, null);
  writeFileSync(
    join(folder, "coverage-compared.json"),
    readFileSync(join(folder, "coverage-met.json"), "utf8"),
  );
  equal(resolved().goal!.comparison, null);
  deepStrictEqual(parted().cases, ["a"]);
  // Without a person's approval a goal is a proposal, which no thread works toward.
  for (const name of ["coverage", "character-model"]) {
    const path = join(goals, `${name}.json`);
    const { approved: _, ...proposed } = JSON.parse(readFileSync(path, "utf8")) as CoverageGoal;
    writeFileSync(path, JSON.stringify(proposed));
    throws(resolved, new RegExp(`${name} is only proposed`));
  }
});

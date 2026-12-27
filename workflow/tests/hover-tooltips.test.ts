import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { CaptureResults } from "../../contracts/generated/typescript/parity-capture-results.js";
import type { ExecutionCoverage } from "../../contracts/generated/typescript/parity-execution-coverage.js";
import { jsonSchemaOf } from "../src/agents/job-output.js";
import { screenCoverage, type ComparedCapture } from "../src/coverage/screen-coverage.js";
import { rankPromptVersion, planActionTypes, scenarioPromptVersion, ScenarioOutputSchema, type PlanAction } from "../src/discovery/job-schemas.js";
import { actedControlNames, caseFileActions, scenarioActions, validatePlan, vocabularyGaps, type PlanVocabulary } from "../src/discovery/plan-validator.js";
import { buildPlanVocabulary, PlanVocabularyDocumentSchema, type VocabularyBinding } from "../src/discovery/plan-vocabulary.js";
import { isProven, proveScenarios, scenarioYield } from "../src/discovery/proof.js";
import { RegistryEntrySchema, ScenarioActionSchema } from "../src/discovery/registry-document.js";
import { emptyRegistry, provedFor } from "../src/discovery/registry.js";
import { computeTargets, isCovered, TargetsDocumentSchema } from "../src/discovery/targets.js";
import { CoverageManifestSchema, type CoverageManifest } from "../src/inventory/coverage-manifest-document.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import { readRunObservation } from "../src/inventory/run-observations.js";
import type { InventoryControl, SourceInventory } from "../src/inventory/source-inventory-document.js";
import { formTree, inventory, scope, scratch, writeRun, type ActionSpec, type CaptureSpec, type NodeSpec } from "./inventory-fixtures.js";

const caseName = "build-Alpha@tooltip";
const runId = "20261003T120000Z-0000aaaa";

// The skills page and its tab control, by what the fixtures call them: the page that holds cmdAdd, and that page's parent.
const createControls = inventory.classes.find((item) => item.name === "frmCreate")!.controls;
const skillsPage = createControls.find((item) => item.name === "cmdAdd")!.parent!;
const characterTabs = createControls.find((item) => item.name === skillsPage)!.parent!;

function added(name: string, formsType: string): InventoryControl {
  return {
    name, type: `System.Windows.Forms.${formsType}`, parent: skillsPage, line: 1, text: null, tag: null, contextMenu: null, dialogResult: null,
    dropDownStyle: null, formsType, nodeMenus: [],
  };
}

/** The examples' inventory with a tree and a label on the skills page, and the tooltips its classes' code gives. */
function withTooltips(tooltips: Readonly<Record<string, string[]>>): SourceInventory {
  const app = structuredClone(inventory);
  for (const item of app.classes) {
    if (item.name === "frmCreate") item.controls.push(added("treGear", "TreeView"), added("lblOne", "Label"));
    item.tooltips = tooltips[item.name] ?? [];
  }
  return app;
}

const app = withTooltips({ SkillControl: ["cmdImprove"], frmCreate: ["cmdAdd", "treGear", "treGear.nodes"], frmSelectGear: ["cmdOK"] });

const tooltip = (name: string): NodeSpec => ["", 0, { name, controlType: "ControlType.ToolTip", className: "tooltips_class32" }];
const page = (...extra: NodeSpec[]) => formTree("Skills", null, [["cmdAdd", 4], ["treGear", 4], ...extra]);
const captured = (capture: string, tree = page()): CaptureSpec => ({ capture, outcome: "performed", tree });
const hovered = captured("after", page(tooltip("Adds a skill.")));
const performed = (...actions: string[]): ActionSpec[] => actions.map((action) => ({ action, outcome: "performed" }));

/** The manifest of one case's run. */
function manifestOf(actions: readonly ActionSpec[], captures: readonly CaptureSpec[], of: SourceInventory = app): CoverageManifest {
  const folder = writeRun(scratch(), runId, [{ case: caseName, actions, captures }]);
  return buildCoverageManifest({
    inventory: of, scope, scopePath: scope.path, plan: [{ name: caseName, mode: "build", captures: captures.map((item) => item.capture) }],
    runs: [readRunObservation(folder)],
  });
}

const plain = performed("capture:before", "hover:cmdAdd", "capture:after");

function shown(manifest: CoverageManifest): string[] {
  return (manifest.tooltips ?? []).filter((item) => item.status === "shown").map((item) => item.name);
}

/** The tooltips measure when the capture before the hover matched and the one after it did or did not. */
function measured(manifest: CoverageManifest, afterMatches: boolean, exceptions: { reason: string; tooltips: string }[] = []) {
  const compared = new Map<string, ComparedCapture[]>([[caseName, [
    { capture: "before", actionIndex: 0, matches: true }, { capture: "after", actionIndex: 2, matches: afterMatches },
  ]]]);
  return screenCoverage({ inventory: app, manifest, compared, goal: { exceptions } }).tooltips;
}

test("a hover whose next capture shows a tooltip proves that tooltip, which counts only when that capture matched", () => {
  const manifest = manifestOf(plain, [captured("before"), hovered]);
  deepStrictEqual(manifest.tooltips, [
    { name: "SkillControl.cmdImprove", class: "SkillControl", status: "unshown" },
    { name: "frmCreate.cmdAdd", class: "frmCreate", status: "shown", proofs: [{ case: caseName, capture: "after", action: "hover:cmdAdd", actionIndex: 1 }] },
    { name: "frmCreate.treGear", class: "frmCreate", status: "unshown" },
    { name: "frmCreate.treGear.nodes", class: "frmCreate", status: "unshown" },
    { name: "frmSelectGear.cmdOK", class: "frmSelectGear", status: "deferred", reason: "opened by a button" },
  ]);
  ok(manifest.interactions.every((item) => item.status !== "exercised"), "a hover exercises no binding");
  const matched = measured(manifest, true);
  equal(matched.total, 5);
  deepStrictEqual(matched.uncovered, ["SkillControl.cmdImprove", "frmCreate.treGear", "frmCreate.treGear.nodes", "frmSelectGear.cmdOK"]);
  ok(measured(manifest, false).uncovered.includes("frmCreate.cmdAdd"), "a capture that differs shows nothing as compared");
});

test("wait and waitFor may stand around a hover", () => {
  const manifest = manifestOf(performed("capture:before", "wait:500", "hover:cmdAdd", "waitFor:Karma", "capture:after"), [captured("before"), hovered]);
  deepStrictEqual(shown(manifest), ["frmCreate.cmdAdd"]);
});

test("a tooltip stays uncovered, and within reach, unless the hover showed it on a control the capture before it matched", () => {
  const without: [string, ActionSpec[], CaptureSpec[]][] = [
    ["no tooltip in the tree", plain, [captured("before"), captured("after")]],
    ["a tooltip without a text", plain, [captured("before"), captured("after", page(tooltip("")))]],
    ["the capture before did not show the control", plain, [captured("before", formTree("Skills", null, [["treGear", 4]])), hovered]],
    ["an acting action before the hover", performed("capture:before", "click:cmdAdd", "hover:cmdAdd", "capture:after"), [captured("before"), hovered]],
    ["an acting action after the hover", performed("capture:before", "hover:cmdAdd", "click:cmdAdd", "capture:after"), [captured("before"), hovered]],
    ["another capture first", performed("capture:before", "hover:cmdAdd", "capture:early", "capture:after"), [captured("before"), captured("early"), hovered]],
    ["a hover that failed", [plain[0]!, { action: "hover:cmdAdd", outcome: "failed" }, plain[2]!], [captured("before"), hovered]],
  ];
  for (const [what, actions, captures] of without) {
    const manifest = manifestOf(actions, captures);
    deepStrictEqual(shown(manifest), [], what);
    const counted = measured(manifest, true);
    ok(counted.uncovered.includes("frmCreate.cmdAdd"), what);
    ok(!counted.outOfReach.some((item) => item.items.includes("frmCreate.cmdAdd")), what);
  }
  deepStrictEqual(shown(manifestOf(plain, [captured("before"), hovered], withTooltips({}))), [], "a class that lists no tooltip");
});

test("a hover on a tree view rests on its selected node, so it proves the tooltip of the tree's nodes only", () => {
  const manifest = manifestOf(performed("capture:before", "hover:treGear", "capture:after"), [captured("before"), hovered]);
  deepStrictEqual(shown(manifest), ["frmCreate.treGear.nodes"]);
});

test("a tooltip that is only the name of a node of the hovered tree, as a cut-off name shows, leaves the nodes' tooltip unshown", () => {
  // The tree is node 7: its selected node, and a node under that one.
  const item = (name: string, parent: number): NodeSpec => ["", parent, { name, controlType: "ControlType.TreeItem", className: "" }];
  const items = [item("Commlink", 7), item("Makeup Compact", 8)];
  const hover = performed("capture:before", "hover:treGear", "capture:after");
  const showing = (text: string) => manifestOf(hover, [captured("before", page(...items)), captured("after", page(...items, tooltip(text)))]);
  for (const name of ["Commlink", "Makeup Compact"]) {
    const manifest = showing(name);
    deepStrictEqual(shown(manifest), [], name);
    ok(measured(manifest, true).uncovered.includes("frmCreate.treGear.nodes"), name);
  }
  deepStrictEqual(shown(showing("Bought for the run.")), ["frmCreate.treGear.nodes"]);
});

test("a deferred class keeps its tooltips out of reach with its reason, and an agreed exception is still taken", () => {
  const manifest = manifestOf(plain, [captured("before"), hovered]);
  deepStrictEqual(measured(manifest, true).outOfReach, [{ reason: "opened by a button", count: 1, items: ["frmSelectGear.cmdOK"] }]);
  const excepted = measured(manifest, true, [{ reason: "agreed", tooltips: "^frmSelectGear[.]cmdOK$" }]);
  equal(excepted.total, 4);
  deepStrictEqual(excepted.outOfReach, []);
});

test("a manifest, a registry entry and a sealed vocabulary written before tooltips stay readable and cover none", () => {
  const older = manifestOf(plain, [captured("before"), hovered]);
  delete older.tooltips;
  equal(measured(CoverageManifestSchema.parse(older), true).uncovered.length, 5);
  const entry = RegistryEntrySchema.parse({
    case: caseName, fixtureCase: "build-Alpha", mode: "build", scenario: "tooltip", fixture: "Alpha.chum", actions: [{ type: "capture", name: "after" }],
    actionsSha256: "d".repeat(64), target: `frmCreate/${skillsPage}`,sourceSha256: app.sourceSha256, proofs: { controls: [], interactions: [] },
    visual: { outcome: "clear", differing: [] }, provenance: { thread: "t", runId, records: ["r"] }, admittedUtc: "2026-10-03T12:00:00.000Z",
  });
  const registry = { ...emptyRegistry({ startupDelaySeconds: 1, settleMilliseconds: 100 }), entries: [entry] };
  deepStrictEqual(provedFor(registry, app.sourceSha256).tooltips, new Set());
  const later = { ...registry, entries: [{ ...entry, proofs: { ...entry.proofs, tooltips: ["frmCreate.cmdAdd"] } }] };
  deepStrictEqual(provedFor(later, app.sourceSha256).tooltips, new Set(["frmCreate.cmdAdd"]));
  const sealed = [{
    name: "frmCreate", scope: "active", tabTexts: [], menus: [], bindings: [], hosted: [],
    controls: [{ name: "cmdAdd", type: "Button", text: null, menus: [], dropDownStyle: null, dialogResult: null }],
  }];
  equal(PlanVocabularyDocumentSchema.parse(sealed)[0]!.controls[0]!.tooltip, undefined);
});

test("a capture with a tooltip over it shows no control, so what the balloon may hide is not counted", () => {
  const under = captured("after", page(["lblOne", 4], tooltip("Adds a skill.")));
  const manifest = manifestOf(plain, [captured("before"), under]);
  const compared = new Map<string, ComparedCapture[]>([[caseName, [
    { capture: "before", actionIndex: 0, matches: false }, { capture: "after", actionIndex: 2, matches: true },
  ]]]);
  const counted = screenCoverage({ inventory: app, manifest, compared, goal: { exceptions: [] } });
  ok(counted.controls.uncovered.includes("frmCreate.cmdAdd"), "its only comparison without the balloon differed");
  ok(counted.controls.uncovered.includes("frmCreate.lblOne"), "it is in the tree only of the capture with the balloon");
  ok(!counted.tooltips.uncovered.includes("frmCreate.cmdAdd"));
});

test("a capture with a tooltip over it compares nothing an action or tab selection before it did", () => {
  const exercised = (actions: ActionSpec[], captures: CaptureSpec[]) => manifestOf(actions, captures).interactions
    .filter((item) => item.status === "exercised").map((item) => `${item.class}.${item.target}.${item.event}`);
  const click = ["frmCreate.cmdAdd.Click"];
  deepStrictEqual(exercised(performed("capture:before", "click:cmdAdd", "capture:after"), [captured("before"), captured("after")]), click);
  deepStrictEqual(exercised(performed("capture:before", "click:cmdAdd", "hover:cmdAdd", "capture:after"), [captured("before"), hovered]), []);
  deepStrictEqual(exercised(
    performed("capture:before", "click:cmdAdd", "hover:cmdAdd", "capture:after", "capture:later"), [captured("before"), hovered, captured("later")],
  ), [], "the first capture after the click is the one that compares it");
  deepStrictEqual(exercised(
    performed("capture:before", "hover:cmdAdd", "capture:tip", "click:cmdAdd", "capture:after"),
    [captured("before"), captured("tip", page(tooltip("Adds a skill."))), captured("after")],
  ), click, "a click after the tooltip's capture is compared by the next one");

  const gear = (...extra: NodeSpec[]) => formTree("Street Gear", "Armor", extra);
  const tab = [`frmCreate.${characterTabs}.SelectedIndexChanged`];
  deepStrictEqual(exercised(performed("capture:before", "selectTab:Street Gear", "capture:after"), [captured("before"), captured("after", gear())]), tab);
  deepStrictEqual(exercised(
    performed("capture:before", "selectTab:Street Gear", "hover:cmdAdd", "capture:after"),
    [captured("before"), captured("after", gear(tooltip("Adds a skill.")))],
  ), []);
});

function act(type: PlanAction["type"], fields: Partial<PlanAction> = {}): PlanAction {
  return { type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields };
}

test("a plan hovers over a control the vocabulary marks, in the window's class or one it hosts, and nothing unsafe", () => {
  const hosting = structuredClone(app);
  hosting.classes.find((item) => item.name === "frmCreate")!.hosts = ["SkillControl"];
  const manifest = buildCoverageManifest({ inventory: hosting, scope, scopePath: scope.path, plan: [], runs: [] });
  const classes = buildPlanVocabulary(hosting, manifest, []);
  const create = classes.find((item) => item.name === "frmCreate")!;
  deepStrictEqual(create.controls.filter((item) => item.tooltip === true).map((item) => item.name), ["cmdAdd", "treGear"]);
  const vocabulary: PlanVocabulary = { fixtures: [{ case: "build-Alpha", form: "frmCreate" }], labels: new Set(), classes, caseActions: new Set(planActionTypes) };
  const validated = (control: string, of: PlanVocabulary = vocabulary) =>
    validatePlan({ case: "build-Alpha", expect: [], actions: [act("hover", { control }), act("capture", { name: "after" })] }, of);
  deepStrictEqual(validated("cmdAdd"), []);
  deepStrictEqual(validated("treGear"), []);
  deepStrictEqual(validated("cmdImprove"), [], "a control of a hosted user control");
  deepStrictEqual(validated("lblOne"), ["action 1 (hover): frmCreate has no control 'lblOne' with a tooltip"]);
  deepStrictEqual(validated("cmdNowhere"), ["action 1 (hover): frmCreate has no control 'cmdNowhere' with a tooltip"]);

  const bound = (event: string): VocabularyBinding =>
    ({ id: `frmCreate.cmdAdd.${event}`, control: "cmdAdd", event, opens: [], prompts: false, closes: false, unsafe: "unsafe: Process.Start" });
  const binding = (event: string) => ({ ...vocabulary, classes: classes.map((item) => (item.name === "frmCreate" ? { ...item, bindings: [bound(event)] } : item)) });
  deepStrictEqual(validated("cmdAdd", binding("MouseHover")), ["action 1 (hover): it raises the unsafe binding frmCreate.cmdAdd.MouseHover (unsafe: Process.Start)"]);
  deepStrictEqual(validated("cmdAdd", binding("Click")), [], "a hover does not click");

  const plan = { case: "build-Alpha", expect: [], actions: [act("hover", { control: "cmdAdd" }), act("capture", { name: "after" })] };
  deepStrictEqual(scenarioActions(plan)[0], { type: "hover", control: "cmdAdd" });
  deepStrictEqual(ScenarioActionSchema.parse({ type: "hover", control: "cmdAdd" }), { type: "hover", control: "cmdAdd" });
  deepStrictEqual(actedControlNames(plan.actions), ["cmdAdd"]);
});

test("the case file schema has hover, a plan action like any other, and the prompt versions stay", () => {
  // The case file's actions as generated from its schema.
  ok(caseFileActions.has("hover"));
  deepStrictEqual(vocabularyGaps([...caseFileActions]), []);
  // The jobs learn what hover does from the answer schema, as the prompt texts are certified and unchanged.
  match(JSON.stringify(jsonSchemaOf(ScenarioOutputSchema)), /hover takes control/);
  deepStrictEqual([rankPromptVersion, scenarioPromptVersion], ["rank-v7", "scenario-v6"]);
});

const tooltipApp = withTooltips({ SkillControl: ["cmdImprove"], frmCreate: ["cmdAdd", "lblOne", "panSkills", "treGear", "treGear.nodes"], frmSelectGear: ["cmdOK"] });
const unrun = buildCoverageManifest({ inventory: tooltipApp, scope, scopePath: scope.path, plan: [], runs: [] });

function tooltipTargets(proved: readonly string[] = []) {
  const document = computeTargets({
    baselineThread: "wf-1", inventory: tooltipApp, manifest: unrun, provedControls: new Set(), provedInteractions: new Set(), provedTooltips: new Set(proved),
  });
  return { document: TargetsDocumentSchema.parse(document), targets: document.targets.filter((item) => item.kind === "tooltips") };
}

test("targets ask for at most three unshown tooltips of one class and page, without those the registry showed", () => {
  const { document, targets } = tooltipTargets();
  deepStrictEqual(targets.map((item) => [item.id, item.tooltips]), [
    ["SkillControl/-#tooltips-cmdImprove", ["SkillControl.cmdImprove"]],
    [`frmCreate/${skillsPage}#tooltips-cmdAdd`, ["frmCreate.cmdAdd", "frmCreate.panSkills", "frmCreate.treGear.nodes"]],
    [`frmCreate/${skillsPage}#tooltips-lblOne`, ["frmCreate.lblOne"]],
  ]);
  ok(targets.every((item) => item.proof !== undefined && /hover/.test(item.proof)));
  equal(document.coveredByRegistry.tooltips, undefined);
  const after = tooltipTargets(["frmCreate.cmdAdd"]);
  deepStrictEqual(after.targets[1]!.tooltips, ["frmCreate.panSkills", "frmCreate.treGear.nodes", "frmCreate.lblOne"]);
  equal(after.document.coveredByRegistry.tooltips, 1);
  const none = { controls: new Set<string>(), interactions: new Set<string>() };
  ok(isCovered(targets[2]!, { ...none, tooltips: new Set(["frmCreate.lblOne"]) }));
  ok(!isCovered(targets[1]!, { ...none, tooltips: new Set(["frmCreate.cmdAdd"]) }));
  ok(!isCovered(targets[2]!, none));
});

test("a scenario and the registry count the tooltips it showed first apart from its controls and bindings", () => {
  const folder = writeRun(scratch(), runId, [{ case: caseName, actions: plain, captures: [captured("before"), hovered] }]);
  const coverage = JSON.parse(readFileSync(join(folder, "coverage.json"), "utf8")) as ExecutionCoverage;
  for (const item of coverage.cases) {
    item.plannedActions = plain.length;
    item.sides = item.sides.map((side) => ({ ...side, contiguous: true, notRun: 0, failures: [] }));
  }
  coverage.invalidReasons = [];
  coverage.valid = true;
  writeFileSync(join(folder, "coverage.json"), JSON.stringify(coverage));
  const results: CaptureResults = {
    runId, threshold: 0.00004,
    results: ["before", "after"].map((capture) => ({
      case: caseName, characterFile: "Alpha.chum", mode: "build" as const, capture, passed: true, reason: "within-threshold" as const, difference: 0,
    })),
  };
  writeFileSync(join(folder, "results.json"), JSON.stringify(results));
  const baseline = buildCoverageManifest({ inventory: app, scope, scopePath: scope.path, plan: [], runs: [] });
  const prove = (controls: readonly string[], tooltips: readonly string[], since = baseline) => proveScenarios({
    runFolder: folder, inventory: app, scope, baseline: since, scenarios: [{ name: caseName, mode: "build", captures: ["before", "after"] }],
    provedControls: new Set(controls), provedInteractions: new Set(), provedTooltips: new Set(tooltips),
  }).proofs[0]!;

  const first = prove([], []);
  deepStrictEqual(first.proofs.tooltips, ["frmCreate.cmdAdd"]);
  const older = { ...baseline };
  delete older.tooltips;
  deepStrictEqual(prove([], [], older).proofs.tooltips, ["frmCreate.cmdAdd"], "a baseline written before tooltips were listed");
  deepStrictEqual(first.proofs.interactions, []);
  const only = prove(first.proofs.controls, []);
  deepStrictEqual(only.proofs, { controls: [], interactions: [], tooltips: ["frmCreate.cmdAdd"] });
  deepStrictEqual([isProven(only), scenarioYield(only)], [true, 1]);
  const again = prove(first.proofs.controls, ["frmCreate.cmdAdd"]);
  deepStrictEqual(again.proofs, { controls: [], interactions: [] });
  deepStrictEqual([isProven(again), scenarioYield(again)], [false, 0]);
});

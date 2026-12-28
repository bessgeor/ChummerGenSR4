import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { screenCoverage, type ComparedCapture } from "../src/coverage/screen-coverage.js";
import { jsonSchemaOf } from "../src/agents/job-output.js";
import { planActionTypes, ScenarioOutputSchema, type PlanAction } from "../src/discovery/job-schemas.js";
import { scenarioActions, validatePlan, type PlanVocabulary } from "../src/discovery/plan-validator.js";
import { buildPlanVocabulary, type VocabularyBinding } from "../src/discovery/plan-vocabulary.js";
import { ScenarioActionSchema } from "../src/discovery/registry-document.js";
import { computeTargets, TargetsDocumentSchema } from "../src/discovery/targets.js";
import type { CoverageManifest } from "../src/inventory/coverage-manifest-document.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import { parseDesigner } from "../src/inventory/designer-parser.js";
import { openedMenu } from "../src/inventory/reach.js";
import { readRunObservation } from "../src/inventory/run-observations.js";
import { InventoryControlSchema, type InventoryControl, type SourceInventory } from "../src/inventory/source-inventory-document.js";
import { formTree, inventory, nodes, scope, scratch, writeRun, type ActionSpec, type CaptureSpec, type NodeSpec } from "./inventory-fixtures.js";

const caseName = "build-Alpha@menu";
const runId = "20261003T120000Z-0000bbbb";

function added(name: string, formsType: string, fields: Partial<InventoryControl> = {}): InventoryControl {
  return {
    name, type: `System.Windows.Forms.${formsType}`, parent: null, line: 1, text: null, tag: null, contextMenu: null, dialogResult: null,
    dropDownStyle: null, formsType, nodeMenus: [], ...fields,
  };
}

const menu = (name: string, windowName: string) => added(name, "ContextMenuStrip", { windowName });
const menuItem = (name: string, parent: string, text: string) => added(name, "ToolStripMenuItem", { parent, text });

/**
 * The examples' inventory with a button that has a menu, and a tree view whose nodes have two menus with one window name,
 * one holding every item text of the other; and a menu no control lists.
 */
function withMenus(): SourceInventory {
  const app = structuredClone(inventory);
  const create = app.classes.find((item) => item.name === "frmCreate")!;
  create.controls.find((item) => item.name === "cmdAdd")!.contextMenu = "cmsQuality";
  create.controls.push(
    added("treGear", "TreeView", { parent: "tabRanks", nodeMenus: ["cmsGear", "cmsGearPlugin"] }),
    added("lblOne", "Label", { parent: "tabRanks" }),
    menu("cmsQuality", "cmsQuality"),
    menuItem("mnuQualityNotes", "cmsQuality", "&Notes"),
    menuItem("mnuQualityAdd", "cmsQuality", "Add"),
    menuItem("mnuQualityAddToo", "cmsQuality", "&Add"),
    menu("cmsGear", "cmsWeapon"),
    menuItem("mnuGearNotes", "cmsGear", "Notes"),
    menuItem("mnuGearSell", "cmsGear", "Sell Item"),
    menu("cmsGearPlugin", "cmsWeapon"),
    menuItem("mnuPluginNotes", "cmsGearPlugin", "Notes"),
    menuItem("mnuPluginSell", "cmsGearPlugin", "Sell Item"),
    menuItem("mnuPluginAdd", "cmsGearPlugin", "Add Plugin"),
    menu("cmsOrphan", "cmsOrphan"),
  );
  for (const [target, event] of [["cmsQuality", "Opening"], ["mnuQualityNotes", "Click"], ["cmsGear", "Opening"], ["cmsGearPlugin", "Opening"]] as const) {
    create.interactions.push({
      id: `frmCreate.${target}.${event}`, target, member: null, event, handlerType: "System.EventHandler", handler: `${target}_${event}`,
      handlerFile: "Chummer/frmCreate.cs", handlerLine: 90, designerLine: 90, opens: [], prompts: [], effects: [], closes: false,
    });
  }
  return app;
}

const app = withMenus();
const create = app.classes.find((item) => item.name === "frmCreate")!;
const control = (name: string) => create.controls.find((item) => item.name === name)!;

const page = (...extra: NodeSpec[]) => formTree("Skills", null, [["cmdAdd", 4], ["treGear", 4], ...extra]);
/** The page with a shown menu over it: the menu's node under the root, then its items. */
function opened(windowName: string, items: readonly string[], extra: readonly NodeSpec[] = []) {
  const under = page(...extra);
  const position = under.length;
  return [
    ...under,
    ...nodes([
      [windowName, 0, { name: "", controlType: "ControlType.Menu" }],
      ...items.map((name): NodeSpec => ["", position, { name, controlType: "ControlType.MenuItem", className: "" }]),
    ]),
  ];
}

const captured = (capture: string, tree = page()): CaptureSpec => ({ capture, outcome: "performed", tree });
const quality = captured("after", opened("cmsQuality", ["Notes", "Add", "Add"]));
const performed = (...actions: string[]): ActionSpec[] => actions.map((action) => ({ action, outcome: "performed" }));
const plain = performed("capture:before", "contextMenu:cmdAdd", "capture:after");

function manifestOf(actions: readonly ActionSpec[], captures: readonly CaptureSpec[], of: SourceInventory = app): CoverageManifest {
  const folder = writeRun(scratch(), runId, [{ case: caseName, actions, captures }]);
  return buildCoverageManifest({
    inventory: of, scope, scopePath: scope.path, plan: [{ name: caseName, mode: "build", captures: captures.map((item) => item.capture) }],
    runs: [readRunObservation(folder)],
  });
}

const unrun = buildCoverageManifest({ inventory: app, scope, scopePath: scope.path, plan: [], runs: [] });

const observed = (manifest: CoverageManifest) => manifest.controls.filter((item) => item.status === "observed").map((item) => item.name);
const menuParts = (manifest: CoverageManifest) => observed(manifest).filter((name) => /^(cms|mnu)/.test(name));
const exercised = (manifest: CoverageManifest) => manifest.interactions
  .filter((item) => item.status === "exercised").map((item) => `${item.target}.${item.event}`);

test("the designer's name of a context menu is read, and an inventory without it stays readable", () => {
  const parsed = parseDesigner({
    designerPath: "Chummer/frmSample.Designer.cs", codePath: "Chummer/frmSample.cs", codeText: "public partial class frmSample : Form { }",
    designerText: [
      "partial class frmSample",
      "{",
      "    private void InitializeComponent()",
      "    {",
      "        this.cmsSampleField.Name = \"cmsSampleWindow\";",
      "        this.cmdAdd.Name = \"cmdAdd\";",
      "        this.Name = \"frmSample\";",
      "    }",
      "    private System.Windows.Forms.ContextMenuStrip cmsSampleField;",
      "    private System.Windows.Forms.Button cmdAdd;",
      "}",
    ].join("\n"),
  })!;
  deepStrictEqual(parsed.controls.map((item) => [item.name, item.windowName]), [["cmsSampleField", "cmsSampleWindow"], ["cmdAdd", undefined]]);
  equal(parsed.instanceName, "frmSample");
  const { windowName: _, ...older } = control("cmsQuality");
  equal(InventoryControlSchema.parse(older).windowName, undefined);
});

test("a shown menu is told by its window name, and among menus that share it by its items", () => {
  equal(openedMenu(create, control("cmdAdd"), "cmsQuality", ["Another text"]), "cmsQuality");
  equal(openedMenu(create, control("treGear"), "cmsWeapon", ["Notes", "Sell Item", "Add Plugin"]), "cmsGearPlugin");
  equal(openedMenu(create, control("treGear"), "cmsWeapon", ["Notes", "Sell Item"]), null, "both menus hold these");
  equal(openedMenu(create, control("treGear"), "", ["Add Plugin"]), null, "a window without a name");
  equal(openedMenu(create, control("treGear"), "cmsQuality", ["Notes"]), null, "not a menu of the control");
});

/** The same menus as a designer creates them, in a container: their windows answer with no name. */
function contained(): SourceInventory {
  const inContainer = withMenus();
  for (const item of inContainer.classes.flatMap((entry) => entry.controls)) {
    if (item.windowName !== undefined) item.windowName = "";
  }
  return inContainer;
}

test("a menu its designer creates in a container has no window name", () => {
  const parsed = parseDesigner({
    designerPath: "Chummer/frmSample.Designer.cs", codePath: "Chummer/frmSample.cs", codeText: "public partial class frmSample : Form { }",
    designerText: [
      "partial class frmSample",
      "{",
      "    private void InitializeComponent()",
      "    {",
      "        this.cmsSampleField = new System.Windows.Forms.ContextMenuStrip(this.components);",
      "        this.cmsBareField = new System.Windows.Forms.ContextMenuStrip();",
      "        this.cmsSampleField.Name = \"cmsSampleWindow\";",
      "        this.cmsBareField.Name = \"cmsBareWindow\";",
      "    }",
      "    private System.Windows.Forms.ContextMenuStrip cmsSampleField;",
      "    private System.Windows.Forms.ContextMenuStrip cmsBareField;",
      "}",
    ].join("\n"),
  })!;
  deepStrictEqual(parsed.controls.map((item) => item.windowName), ["", "cmsBareWindow"]);
  equal(InventoryControlSchema.parse({ ...control("cmsQuality"), windowName: "" }).windowName, "");
});

test("a menu whose window has no name is told by all of its items, unless another has the same", () => {
  const form = contained().classes.find((item) => item.name === "frmCreate")!;
  const of = (name: string) => form.controls.find((item) => item.name === name)!;
  const told = (name: string, shown: string[]) => openedMenu(form, of(name), "", shown);
  equal(told("treGear", ["Add Plugin", "Sell Item", "Notes"]), "cmsGearPlugin");
  equal(told("treGear", ["Notes", "Sell Item"]), "cmsGear", "the other menu holds these and one more");
  equal(told("treGear", ["Add Plugin"]), null, "a part of a menu's items");
  equal(told("cmdAdd", ["Notes", "Add", "Add"]), "cmsQuality");
  equal(told("cmdAdd", ["Notes"]), null, "not all of the menu's items");
  const orphan = of("cmsOrphan");
  form.controls.push({ ...orphan, name: "mnuOrphanNotes", type: "System.Windows.Forms.ToolStripMenuItem", formsType: "ToolStripMenuItem", parent: "cmsOrphan", text: "&Notes" });
  form.controls.push({ ...orphan, name: "mnuOrphanSell", type: "System.Windows.Forms.ToolStripMenuItem", formsType: "ToolStripMenuItem", parent: "cmsOrphan", text: "Sell Item" });
  equal(told("treGear", ["Notes", "Sell Item"]), null, "a menu the tree does not list has the same items");
});

test("a shown menu without a window name counts when its items tell it", () => {
  const inContainer = contained();
  const manifest = manifestOf(plain, [captured("before"), captured("after", opened("", ["Notes", "Add", "Add"]))], inContainer);
  deepStrictEqual(menuParts(manifest), ["cmsQuality", "mnuQualityNotes"]);
  deepStrictEqual(exercised(manifest), ["cmsQuality.Opening"]);
  const tree = manifestOf(performed("capture:before", "contextMenu:treGear", "capture:after"),
    [captured("before"), captured("after", opened("", ["Notes", "Sell Item"]))], inContainer);
  deepStrictEqual(menuParts(tree), ["cmsGear", "mnuGearNotes", "mnuGearSell"]);
});

test("a shown menu observes the menu and the items it can tell, and proves the menu's Opening only", () => {
  const manifest = manifestOf(plain, [captured("before"), quality]);
  deepStrictEqual(menuParts(manifest), ["cmsQuality", "mnuQualityNotes"]);
  deepStrictEqual(exercised(manifest), ["cmsQuality.Opening"], "no item was clicked");
  const shared = manifestOf(performed("capture:before", "contextMenu:treGear", "capture:after"),
    [captured("before"), captured("after", opened("cmsWeapon", ["Notes", "Sell Item", "Add Plugin"]))]);
  deepStrictEqual(menuParts(shared), ["cmsGearPlugin", "mnuPluginNotes", "mnuPluginSell", "mnuPluginAdd"]);
});

test("a capture with a shown menu shows no other control and compares nothing another action did", () => {
  const under = captured("after", opened("cmsQuality", ["Notes"], [["lblOne", 4]]));
  ok(!observed(manifestOf(plain, [captured("before"), under])).includes("lblOne"));
  const click = manifestOf(performed("capture:before", "click:cmdAdd", "contextMenu:cmdAdd", "capture:after"), [captured("before"), quality]);
  deepStrictEqual(exercised(click), [], "the click has no capture of its own, and none stands before the menu");
  const between = manifestOf(performed("capture:before", "click:cmdAdd", "capture:mid", "contextMenu:cmdAdd", "capture:after"),
    [captured("before"), captured("mid"), quality]);
  deepStrictEqual(exercised(between), ["cmdAdd.Click", "cmsQuality.Opening"]);
});

test("a menu that is not a WinForms one, as a text box's own, covers its capture too", () => {
  const under = formTree("Street Gear", null, [["lblOne", 4]]);
  const native = [...under, ...nodes([
    ["", 0, { name: "", controlType: "ControlType.Menu", className: "#32768" }],
    ["", under.length, { name: "Undo", controlType: "ControlType.MenuItem", className: "" }],
  ])];
  deepStrictEqual(observed(manifestOf(performed("capture:after"), [captured("after", native)])), []);
  const click = performed("capture:before", "click:cmdAdd", "contextMenu:lblOne", "capture:after");
  const select = performed("capture:before", "selectTab:Street Gear", "capture:after");
  for (const [actions, proved] of [[click, "cmdAdd.Click"], [select, "tabAllPages.SelectedIndexChanged"]] as const) {
    deepStrictEqual(exercised(manifestOf(actions, [captured("before"), captured("after", under)])), [proved], "without the menu");
    deepStrictEqual(exercised(manifestOf(actions, [captured("before"), captured("after", native)])), [], proved);
  }
});

test("a menu that was not shown, or cannot be told, proves nothing", () => {
  const without: [string, ActionSpec[], CaptureSpec[]][] = [
    ["no menu in the tree", plain, [captured("before"), captured("after")]],
    ["another window name", plain, [captured("before"), captured("after", opened("cmsOther", ["Notes"]))]],
    ["a menu window without a name", plain, [captured("before"), captured("after", opened("", ["Notes"]))]],
    ["a failed action", [plain[0]!, { action: "contextMenu:cmdAdd", outcome: "failed" }, plain[2]!], [captured("before"), quality]],
    ["no capture before", performed("contextMenu:cmdAdd", "capture:after"), [quality]],
    ["items both menus hold", performed("capture:before", "contextMenu:treGear", "capture:after"),
      [captured("before"), captured("after", opened("cmsWeapon", ["Notes", "Sell Item"]))]],
  ];
  for (const [what, actions, captures] of without) {
    const manifest = manifestOf(actions, captures);
    deepStrictEqual(menuParts(manifest), [], what);
    deepStrictEqual(exercised(manifest), [], what);
  }
});

test("an invoked item is still proved by its text, without a menu in any tree", () => {
  const manifest = manifestOf(performed("capture:before", "contextMenu:cmdAdd=Notes", "capture:after"), [captured("before"), captured("after")]);
  deepStrictEqual(exercised(manifest), ["cmsQuality.Opening", "mnuQualityNotes.Click"]);
  deepStrictEqual(menuParts(manifest), []);
});

test("coverage counts a told menu only with a matching capture, and says why an untold one is out of reach", () => {
  const manifest = manifestOf(plain, [captured("before"), quality]);
  const counted = (matches: boolean) => screenCoverage({
    inventory: app, manifest, goal: { exceptions: [] },
    compared: new Map<string, ComparedCapture[]>([[caseName, [
      { capture: "before", actionIndex: 0, matches: true }, { capture: "after", actionIndex: 2, matches },
    ]]]),
  });
  const matched = counted(true);
  for (const name of ["frmCreate.cmsQuality", "frmCreate.mnuQualityNotes"]) {
    ok(matched.controls.coveredBy.has(name), name);
    ok(counted(false).controls.uncovered.includes(name), name);
    ok(!counted(false).controls.outOfReach.some((entry) => entry.items.includes(name)), name);
  }
  ok(matched.actions.coveredBy.has("frmCreate.cmsQuality.Opening"));
  ok(counted(false).actions.uncovered.includes("frmCreate.cmsQuality.Opening"));
  const untold = matched.controls.outOfReach.find((entry) => /shown context menu cannot tell it/.test(entry.reason))!;
  deepStrictEqual([...untold.items].sort(), [
    "frmCreate.cmsGear", "frmCreate.cmsOrphan", "frmCreate.mnuGearNotes", "frmCreate.mnuGearSell", "frmCreate.mnuQualityAdd",
    "frmCreate.mnuQualityAddToo",
  ]);
  ok(matched.controls.outOfReach.some((entry) => /no window of its own/.test(entry.reason) && entry.items.includes("frmMain.mnuFile")));
});

test("targets ask for each told menu apart, and for the Opening of the menus a case can prove", () => {
  const targets = TargetsDocumentSchema.parse(computeTargets({
    baselineThread: "wf-1", inventory: app, manifest: unrun, provedControls: new Set(), provedInteractions: new Set(),
  })).targets;
  const menus = targets.filter((item) => item.id.includes("#menu-"));
  deepStrictEqual(menus.map((item) => [item.id, item.kind, item.controls.map((entry) => entry.name)]).sort(), [
    ["frmCreate/tabRanks#menu-cmsGearPlugin", "controls", ["cmsGearPlugin", "mnuPluginNotes", "mnuPluginSell", "mnuPluginAdd"]],
    ["frmCreate/tabRanks#menu-cmsQuality", "controls", ["cmsQuality", "mnuQualityNotes"]],
  ]);
  ok(menus.every((item) => item.proof !== undefined && /contextMenu with item null/.test(item.proof)));
  const bindings = targets.flatMap((item) => item.interactions);
  ok(bindings.includes("frmCreate.cmsQuality.Opening") && bindings.includes("frmCreate.cmsGearPlugin.Opening"));
  ok(!bindings.includes("frmCreate.cmsGear.Opening"), "no case can tell that menu");
});

function act(type: PlanAction["type"], fields: Partial<PlanAction> = {}): PlanAction {
  return { type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields };
}

test("a plan opens a control's menu without an item, and its case action has none", () => {
  const classes = buildPlanVocabulary(app, unrun, []);
  const form = classes.find((item) => item.name === "frmCreate")!;
  deepStrictEqual(form.menus.map((item) => [item.name, item.capturable]),
    [["cmsGear", undefined], ["cmsGearPlugin", true], ["cmsQuality", true]]);
  const vocabulary: PlanVocabulary = { fixtures: [{ case: "build-Alpha", form: "frmCreate" }], labels: new Set(), classes, caseActions: new Set(planActionTypes) };
  const plan = (name: string) => ({
    case: "build-Alpha", expect: [], actions: [act("contextMenu", { control: name }), act("saveReload"), act("capture", { name: "after" })],
  });
  deepStrictEqual(validatePlan(plan("cmdAdd"), vocabulary), []);
  deepStrictEqual(validatePlan(plan("lblOne"), vocabulary), ["action 1 (contextMenu): lblOne of frmCreate has no context menu"]);

  const bound = (name: string, event: string): VocabularyBinding =>
    ({ id: `frmCreate.${name}.${event}`, control: name, event, opens: [], prompts: false, closes: false, unsafe: "unsafe: network" });
  const binding = (name: string, event: string) => ({
    ...vocabulary, classes: classes.map((item) => (item.name === "frmCreate" ? { ...item, bindings: [bound(name, event)] } : item)),
  });
  deepStrictEqual(validatePlan(plan("cmdAdd"), binding("cmsQuality", "Opening")),
    ["action 1 (contextMenu): it raises the unsafe binding frmCreate.cmsQuality.Opening (unsafe: network)"]);
  deepStrictEqual(validatePlan(plan("cmdAdd"), binding("mnuQualityNotes", "Click")), [], "no item is clicked");

  deepStrictEqual(scenarioActions(plan("cmdAdd"))[0], { type: "contextMenu", control: "cmdAdd" });
  deepStrictEqual(ScenarioActionSchema.parse({ type: "contextMenu", control: "cmdAdd" }), { type: "contextMenu", control: "cmdAdd" });
  deepStrictEqual(ScenarioActionSchema.parse({ type: "contextMenu", control: "cmdAdd", item: "Notes" }),
    { type: "contextMenu", control: "cmdAdd", item: "Notes" });
  ok(JSON.stringify(jsonSchemaOf(ScenarioOutputSchema)).includes("contextMenu with item null"));
});

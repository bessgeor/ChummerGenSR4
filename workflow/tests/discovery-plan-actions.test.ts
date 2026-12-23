import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PlanActionSchema, planActionTypes, ScenarioOutputSchema, type Plan, type PlanAction } from "../src/discovery/job-schemas.js";
import { caseFileActions, planActions, scenarioActions, validatePlan, vocabularyGaps, type PlanVocabulary } from "../src/discovery/plan-validator.js";
import { buildPlanVocabulary, type VocabularyBinding, type VocabularyClass, type VocabularyControl } from "../src/discovery/plan-vocabulary.js";
import { ScenarioActionSchema } from "../src/discovery/registry-document.js";
import { validateScenario } from "../src/discovery/validation.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import { withoutAccelerators } from "../src/inventory/reach.js";
import type { InventoryClass, InventoryControl, InventoryInteraction, SourceInventory } from "../src/inventory/source-inventory-document.js";
import type { Scope } from "../src/inventory/scope.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function act(type: PlanAction["type"], fields: Partial<PlanAction> = {}): PlanAction {
  return { type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields };
}

function control(name: string, type: string, fields: Partial<VocabularyControl> = {}): VocabularyControl {
  return { name, type, text: null, menus: [], dropDownStyle: null, dialogResult: null, ...fields };
}

function binding(item: string, target: string, event: string, fields: Partial<VocabularyBinding> = {}): VocabularyBinding {
  return { id: `${item}.${target}.${event}`, control: target, event, opens: [], prompts: false, closes: false, unsafe: null, ...fields };
}

/** The career and build forms with a dialog the build form's gear button opens. */
const classes: VocabularyClass[] = [
  {
    name: "frmCareer", scope: "active", tabTexts: ["Attributes", "Cyberware and Bioware", "Calendar"],
    controls: [
      control("lblBOD", "Label", { text: "BOD" }), control("cmdImproveBOD", "Button", { text: "+" }), control("cmdKarmaSplit", "Button"),
      control("chkIgnoreRules", "CheckBox"), control("rdoKarma", "RadioButton"), control("txtNotes", "TextBox"), control("nudKarma", "NumericUpDown"),
      control("cboStyle", "ComboBox", { dropDownStyle: "DropDownList" }), control("cboName", "ComboBox"), control("lstQualities", "ListBox"),
      control("lvwCalendar", "ListView"), control("treCyberware", "TreeView", { menus: ["cmsCyberware"] }), control("cmdExport", "Button"),
      control("tsbSave", "ToolStripButton"), control("cmsCyberware", "ContextMenuStrip"), control("cmdKarmaGained", "Button"),
      control("tsCyberwareSell", "ToolStripMenuItem", { text: "&Sell Item" }), control("tsCyberwareNotes", "ToolStripMenuItem", { text: "&Notes && Tags" }),
    ],
    menus: [{ name: "cmsCyberware", items: [{ name: "tsCyberwareSell", text: "&Sell Item" }, { name: "tsCyberwareNotes", text: "&Notes && Tags" }] }],
    bindings: [
      binding("frmCareer", "cmdImproveBOD", "Click", { prompts: true }), binding("frmCareer", "cmdExport", "Click", { unsafe: "unsafe: SaveFileDialog" }),
      binding("frmCareer", "tsCyberwareSell", "Click", { prompts: true }), binding("frmCareer", "cmsCyberware", "Opening"),
      binding("frmCareer", "chkIgnoreRules", "CheckedChanged", { prompts: true }),
      binding("frmCareer", "cmdKarmaGained", "Click", { opens: ["frmExpense"], prompts: true }),
    ],
    hosted: [],
  },
  {
    name: "frmExpense", scope: "reachable", tabTexts: [],
    controls: [control("nudAmount", "NumericUpDown"), control("txtDescription", "TextBox"), control("cmdOK", "Button")],
    menus: [],
    bindings: [binding("frmExpense", "cmdOK", "Click", { closes: true })],
    hosted: [],
  },
  {
    name: "frmCreate", scope: "active", tabTexts: ["Street Gear", "Gear"],
    controls: [control("cmdAddGear", "Button", { text: "Add Gear" })],
    menus: [],
    bindings: [binding("frmCreate", "cmdAddGear", "Click", { opens: ["frmSelectGear"] })],
    hosted: [],
  },
  {
    name: "frmSelectGear", scope: "reachable", tabTexts: [],
    controls: [control("cboCategory", "ComboBox", { dropDownStyle: "DropDownList" }), control("cmdOK", "Button"), control("cmdCancel", "Button", { dialogResult: "Cancel" })],
    menus: [],
    bindings: [binding("frmSelectGear", "cmdOK", "Click", { closes: true })],
    hosted: [],
  },
];

/** A capture runner that performs every plan action. */
const vocabulary: PlanVocabulary = {
  fixtures: [{ case: "build-Alpha", form: "frmCreate" }, { case: "career-Beta", form: "frmCareer" }],
  labels: new Set(["Selected Armor"]),
  classes,
  caseActions: new Set(planActionTypes),
};

function career(...actions: PlanAction[]): string[] {
  return validatePlan({ case: "career-Beta", expect: [], actions: [...actions, act("capture", { name: "after" })] }, vocabulary);
}

test("every case file schema action is a plan action or an exclusion with a reason", () => {
  const schema = JSON.parse(readFileSync(join(repositoryRoot, "contracts", "schemas", "parity-cases.schema.json"), "utf8")) as { definitions: { CaseActionType: { enum: string[] } } };
  const actions = schema.definitions.CaseActionType.enum;
  ok(actions.includes("include") && actions.includes("click"));
  deepStrictEqual(vocabularyGaps(actions), []);
  deepStrictEqual(vocabularyGaps([...actions, "dragDrop"]), ["the case file action 'dragDrop' is neither a plan action nor excluded with a reason"]);
  for (const type of planActionTypes) ok(planActions[type].fields !== undefined, type);
});

test("an include answers the schema and is an invalid plan, not an invalid answer", () => {
  const plan = { case: "career-Beta", expect: [], actions: [act("include", { name: "common" }), act("capture", { name: "a" })] };
  const output = ScenarioOutputSchema.parse({ outcome: "plan", reason: "r", plan });
  deepStrictEqual(validateScenario(output, { target: { id: "t", kind: "controls", class: "frmCareer", mode: "career", pages: [], controls: [], tabControl: null, interactions: [] }, fixtures: [{ case: "career-Beta" }] } as never), []);
  deepStrictEqual(validatePlan(output.plan!, vocabulary), ["action 1 (include): include is not a plan action: a plan writes its actions out instead of naming a sequence of the case file"]);
});

test("each acting action takes the types the runner acts on and no other", () => {
  const right: [PlanAction, string][] = [
    [act("click", { control: "cmdImproveBOD" }), "Button"], [act("click", { control: "chkIgnoreRules" }), "CheckBox"], [act("click", { control: "rdoKarma" }), "RadioButton"],
    [act("setValue", { control: "txtNotes", value: "x" }), "TextBox"], [act("setValue", { control: "nudKarma", value: "5" }), "NumericUpDown"],
    [act("setValue", { control: "cboName", value: "Sam" }), "editable ComboBox"], [act("selectItem", { control: "cboStyle", item: "Street" }), "ComboBox"],
    [act("selectItem", { control: "lstQualities", item: "Lucky" }), "ListBox"], [act("selectItem", { control: "lvwCalendar", item: "2072" }), "ListView"],
    [act("selectItem", { control: "treCyberware", item: "Datajack" }), "TreeView"], [act("contextMenu", { control: "treCyberware", item: "Notes & Tags" }), "TreeView with node menu"],
  ];
  for (const [action, what] of right) {
    const answered = action.control === "cmdImproveBOD" || action.control === "chkIgnoreRules" ? [act("answerMessageBox", { button: "No" })] : [];
    deepStrictEqual(career(action, ...answered), [], `${action.type} on a ${what}`);
  }
  deepStrictEqual(career(act("click", { control: "lblBOD" })), ["action 1 (click): lblBOD of frmCareer is a Label, which does not take click"]);
  deepStrictEqual(career(act("click", { control: "tsbSave" })), ["action 1 (click): tsbSave of frmCareer is a ToolStripButton, which does not take click"]);
  deepStrictEqual(career(act("setValue", { control: "lstQualities", value: "x" })), ["action 1 (setValue): lstQualities of frmCareer is a ListBox, which does not take setValue"]);
  deepStrictEqual(career(act("setValue", { control: "cboStyle", value: "x" })), ["action 1 (setValue): cboStyle of frmCareer is a ComboBox with DropDownStyle DropDownList, which does not take setValue"]);
  deepStrictEqual(career(act("selectItem", { control: "txtNotes", item: "x" })), ["action 1 (selectItem): txtNotes of frmCareer is a TextBox, which does not take selectItem"]);
  deepStrictEqual(career(act("contextMenu", { control: "lstQualities", item: "Sell Item" })), ["action 1 (contextMenu): lstQualities of frmCareer has no context menu"]);
  deepStrictEqual(career(act("click", { control: "cmdNowhere" })), ["action 1 (click): frmCareer has no control 'cmdNowhere'"]);
  deepStrictEqual(career(act("click", { control: "cmdExport" })), ["action 1 (click): it raises the unsafe binding frmCareer.cmdExport.Click (unsafe: SaveFileDialog)"]);
});

test("each acting action needs its own fields and bounded texts", () => {
  deepStrictEqual(career(act("click")), ["action 1 (click): it needs control"]);
  deepStrictEqual(career(act("click", { control: "cmdImproveBOD", item: "x" })), ["action 1 (click): it takes no item"]);
  deepStrictEqual(career(act("setValue", { control: "txtNotes" })), ["action 1 (setValue): it needs value"]);
  deepStrictEqual(career(act("setValue", { control: "txtNotes", value: "" })), ["action 1 (setValue): the value is empty"]);
  deepStrictEqual(career(act("selectItem", { control: "lstQualities", item: "x".repeat(201) })), ["action 1 (selectItem): the item has 201 characters, at most 200 allowed"]);
  deepStrictEqual(career(act("answerMessageBox")), ["action 1 (answerMessageBox): it needs button", "action 1 (answerMessageBox): no acting action before it since the last tab selection can show a message box"]);
  deepStrictEqual(career(act("saveReload", { control: "x" })), ["action 1 (saveReload): it takes no control"]);
  equal(career(act("contextMenu", { control: "treCyberware", item: "" }))[0], "action 1 (contextMenu): the item is empty");
  equal(career(act("contextMenu", { control: "treCyberware", item: "x".repeat(201) }))[0], "action 1 (contextMenu): the item has 201 characters, at most 200 allowed");
});

test("an action raises its control's focus, check state and drop-down events, so an unsafe binding on one makes the plan invalid", () => {
  const unsafe = "unsafe: OpenFileDialog";
  const bound = (target: string, event: string) => binding("frmCareer", target, event, { unsafe });
  const withBindings: PlanVocabulary = {
    ...vocabulary,
    classes: [{ ...classes[0]!, bindings: [bound("txtNotes", "Enter"), bound("nudKarma", "GotFocus"), bound("chkIgnoreRules", "CheckStateChanged"), bound("treCyberware", "Enter"), bound("cboStyle", "DropDown")] }],
  };
  const raised: [PlanAction, string][] = [
    [act("setValue", { control: "txtNotes", value: "x" }), "frmCareer.txtNotes.Enter"],
    [act("setValue", { control: "nudKarma", value: "5" }), "frmCareer.nudKarma.GotFocus"],
    [act("click", { control: "chkIgnoreRules" }), "frmCareer.chkIgnoreRules.CheckStateChanged"],
    [act("contextMenu", { control: "treCyberware", item: "Sell Item" }), "frmCareer.treCyberware.Enter"],
    [act("selectItem", { control: "cboStyle", item: "Street" }), "frmCareer.cboStyle.DropDown"],
  ];
  for (const [action, id] of raised) {
    deepStrictEqual(validatePlan({ case: "career-Beta", expect: [], actions: [action, act("capture", { name: "a" })] }, withBindings), [
      `action 1 (${action.type}): it raises the unsafe binding ${id} (${unsafe})`,
    ]);
  }
});

test("a SplitButton is a button: its WinForms base type takes click", () => {
  const inventory: SourceInventory = {
    schemaVersion: 5, sourceSha256: "a".repeat(64), languageSha256: null, totals: { classes: 2, controls: 9, interactions: 1 },
    classes: [inventoryClass("frmCareer", [
      inventoryControl("tabGear", "System.Windows.Forms.TabPage", "TabPage", { text: "Gear" }),
      inventoryControl("cmdKarmaSplit", "Chummer.SplitButton", "Button"), inventoryControl("treGear", "System.Windows.Forms.TreeView", "TreeView", { nodeMenus: ["cmsGear"] }),
      inventoryControl("cmsGear", "System.Windows.Forms.ContextMenuStrip", "ContextMenuStrip"),
      inventoryControl("tsGearSell", "System.Windows.Forms.ToolStripMenuItem", "ToolStripMenuItem", { parent: "cmsGear", text: "&Sell Item" }),
      inventoryControl("cmdDeleteGear", "System.Windows.Forms.Button", "Button", { contextMenu: "cmsDeleteGear" }),
      inventoryControl("cmsDeleteGear", "System.Windows.Forms.ContextMenuStrip", "ContextMenuStrip"),
      inventoryControl("tsGearDeleteAll", "System.Windows.Forms.ToolStripMenuItem", "ToolStripMenuItem", { parent: "cmsDeleteGear", text: "Delete &All" }),
    ]), { ...inventoryClass("frmSelectGear", [inventoryControl("cmdOK", "System.Windows.Forms.Button", "Button")]), interactions: [] }],
  };
  const scope: Scope = {
    path: "scope.json", sha256: "c".repeat(64), deferredEvents: {},
    classes: { frmCareer: { scope: "active", reason: "the career form" }, frmSelectGear: { scope: "active", reason: "the gear dialog" } },
  };
  const manifest = buildCoverageManifest({ inventory, scope, scopePath: scope.path, plan: [], runs: [] });
  const built = buildPlanVocabulary(inventory, manifest, [{ key: "Tab_Gear", text: "Gear" }]);
  deepStrictEqual(built[0]!.controls.find((item) => item.name === "cmdKarmaSplit")?.type, "Button");
  deepStrictEqual(built[0]!.controls.find((item) => item.name === "treGear")?.menus, ["cmsGear"]);
  deepStrictEqual(built[0]!.controls.find((item) => item.name === "cmdDeleteGear")?.menus, ["cmsDeleteGear"], "its designer context menu");
  deepStrictEqual(built[0]!.menus, [
    { name: "cmsDeleteGear", items: [{ name: "tsGearDeleteAll", text: "Delete &All" }] }, { name: "cmsGear", items: [{ name: "tsGearSell", text: "&Sell Item" }] },
  ]);
  deepStrictEqual(built.map((item) => [item.name, item.tabTexts]), [["frmCareer", ["Gear"]], ["frmSelectGear", []]], "a class without tab pages has no tab texts, not the language file's");
  const plan: Plan = { case: "career-Beta", expect: [], actions: [act("click", { control: "cmdKarmaSplit" }), act("contextMenu", { control: "treGear", item: "Sell Item" }), act("capture", { name: "a" })] };
  deepStrictEqual(validatePlan(plan, { ...vocabulary, classes: built }), []);
  const onButton: Plan = { ...plan, actions: [act("contextMenu", { control: "cmdDeleteGear", item: "Delete All" }), act("capture", { name: "a" })] };
  deepStrictEqual(validatePlan(onButton, { ...vocabulary, classes: built }), [], "a button with a designer context menu takes contextMenu");
  deepStrictEqual(career(act("click", { control: "cmdKarmaSplit" })), []);
});

test("a context menu item is named by its text without accelerator ampersands", () => {
  equal(withoutAccelerators("&Sell Item"), "Sell Item");
  equal(withoutAccelerators("&Notes && Tags"), "Notes & Tags");
  deepStrictEqual(career(act("contextMenu", { control: "treCyberware", item: "Sell Item" }), act("answerMessageBox", { button: "Yes" })), []);
  deepStrictEqual(career(act("contextMenu", { control: "treCyberware", item: "&Sell Item" })), [
    "action 1 (contextMenu): treCyberware of frmCareer has no context menu item '&Sell Item' (cmsCyberware); name an item by its text without accelerator ampersands",
  ]);
  deepStrictEqual(career(act("contextMenu", { control: "treCyberware", item: "Sell" })).length, 1);
});

test("a plan that adds gear acts in the dialog the button opens and returns to the form after its OK", () => {
  const plan: Plan = {
    case: "build-Alpha", expect: [],
    actions: [
      act("click", { control: "cmdAddGear" }), act("selectItem", { control: "cboCategory", item: "Commlink" }), act("capture", { name: "dialog" }),
      act("click", { control: "cmdOK" }), act("selectTab", { name: "Street Gear" }), act("capture", { name: "gear" }),
    ],
  };
  deepStrictEqual(validatePlan(plan, vocabulary), []);
  deepStrictEqual(scenarioActions(plan), [
    { type: "click", control: "cmdAddGear" }, { type: "selectItem", control: "cboCategory", item: "Commlink" }, { type: "capture", name: "dialog" },
    { type: "click", control: "cmdOK" }, { type: "selectTab", name: "Street Gear" }, { type: "capture", name: "gear" },
  ]);
  const actions = (...middle: PlanAction[]) => validatePlan({ ...plan, actions: [act("click", { control: "cmdAddGear" }), ...middle, act("capture", { name: "a" })] }, vocabulary);
  deepStrictEqual(actions(act("selectTab", { name: "Street Gear" })), [], "the button's code may not have opened the dialog");
  deepStrictEqual(actions(act("selectTab", { name: "Nowhere" })), ["action 2 (selectTab): 'Nowhere' is not a known tab text of frmSelectGear"]);
  deepStrictEqual(actions(act("selectItem", { control: "cboCategory", item: "Commlink" }), act("selectTab", { name: "Street Gear" })),
    ["action 3 (selectTab): 'Street Gear' is not a known tab text of frmSelectGear"], "an action on the dialog's own control says it is open");
  deepStrictEqual(actions(act("click", { control: "cmdCancel" }), act("selectTab", { name: "Gear" })), [], "a designer DialogResult closes the dialog");
  deepStrictEqual(actions(act("click", { control: "cmdOK" }), act("selectItem", { control: "cboCategory", item: "Commlink" })), [], "the button's code may open the dialog again");
  deepStrictEqual(actions(act("click", { control: "cmdOK" }), act("selectItem", { control: "cboStyle", item: "Commlink" })), ["action 3 (selectItem): frmCreate has no control 'cboStyle'"]);
  deepStrictEqual(actions(act("selectItem", { control: "cboCategory", item: "Commlink" }), act("saveReload")), ["action 3 (saveReload): it saves and reopens the character from its form, but the plan acts in frmSelectGear"]);
  deepStrictEqual(validatePlan({ ...plan, actions: [act("click", { control: "cmdOK" }), act("capture", { name: "a" })] }, vocabulary), ["action 1 (click): frmCreate has no control 'cmdOK'"]);
});

test("an OK button that can show a message box returns to the form too, whatever opened its dialog", () => {
  const prompting: PlanVocabulary = {
    ...vocabulary,
    classes: classes.map((item) => (item.name === "frmSelectGear" ? { ...item, bindings: [binding("frmSelectGear", "cmdOK", "Click", { closes: true, prompts: true })] } : item)),
  };
  const plan: Plan = {
    case: "build-Alpha", expect: [],
    actions: [
      act("click", { control: "cmdAddGear" }), act("click", { control: "cmdOK" }), act("answerMessageBox", { button: "Yes" }),
      act("selectTab", { name: "Street Gear" }), act("click", { control: "cmdAddGear" }), act("capture", { name: "again" }),
    ],
  };
  deepStrictEqual(validatePlan(plan, prompting), []);
});

test("a plan goes on in the form when a binding that can open a dialog did not, and in a dialog a message box kept open", () => {
  const careful: PlanVocabulary = {
    ...vocabulary,
    classes: classes.map((item) => (item.name === "frmCreate" ? {
      ...item,
      controls: [...item.controls, control("treGear", "TreeView"), control("cmdDeleteGear", "Button"), control("cmdExport", "Button")],
      bindings: [
        ...item.bindings, binding("frmCreate", "treGear", "AfterSelect", { opens: ["frmExpense", "frmSelectGear"] }),
        binding("frmCreate", "cmdDeleteGear", "Click", { opens: ["frmExpense"], prompts: true }), binding("frmCreate", "cmdExport", "Click", { unsafe: "unsafe: SaveFileDialog" }),
      ],
    } : item.name === "frmSelectGear" ? { ...item, bindings: [binding("frmSelectGear", "cmdOK", "Click", { closes: true, prompts: true })] } : item)),
  };
  const build = (...actions: PlanAction[]) => validatePlan({ case: "build-Alpha", expect: [], actions: [...actions, act("capture", { name: "after" })] }, careful);
  const select = act("selectItem", { control: "treGear", item: "Commlink" });
  const remove = act("click", { control: "cmdDeleteGear" });
  deepStrictEqual(build(select, remove, act("answerMessageBox", { button: "No" }), select, remove, act("answerMessageBox", { button: "Yes" }), act("selectTab", { name: "Gear" })), []);
  // The dialog's OK may show a message box and leave the dialog open.
  const add = act("click", { control: "cmdAddGear" });
  const accept = act("click", { control: "cmdOK" });
  const category = act("selectItem", { control: "cboCategory", item: "Commlink" });
  deepStrictEqual(build(add, accept, act("answerMessageBox", { button: "OK" }), category, accept, act("selectTab", { name: "Gear" })), []);
  // The code behind an OK, or behind the button that opened its dialog, may open the next form once the dialog closes.
  const chained: PlanVocabulary = {
    ...vocabulary,
    classes: classes.map((item) => (item.name === "frmSelectGear" ? { ...item, bindings: [binding("frmSelectGear", "cmdOK", "Click", { closes: true, opens: ["frmExpense"] })] } : item)),
  };
  const amount = act("setValue", { control: "nudAmount", value: "5" });
  const end = act("capture", { name: "after" });
  deepStrictEqual(validatePlan({ case: "build-Alpha", expect: [], actions: [add, category, accept, amount, accept, act("selectTab", { name: "Gear" }), end] }, chained), []);
  // What no possible window has is still refused, and an unsafe binding in any of them always is.
  deepStrictEqual(build(select, act("click", { control: "cmdNowhere" })), ["action 2 (click): frmExpense or frmSelectGear has no control 'cmdNowhere'"]);
  deepStrictEqual(build(select, act("click", { control: "cmdExport" })), ["action 2 (click): it raises the unsafe binding frmCreate.cmdExport.Click (unsafe: SaveFileDialog)"]);
});

test("a karma plan answers the confirmation its button shows", () => {
  const plan: Plan = {
    case: "career-Beta", expect: [],
    actions: [act("selectTab", { name: "Attributes" }), act("click", { control: "cmdImproveBOD" }), act("wait", { milliseconds: 500 }), act("answerMessageBox", { button: "Yes" }), act("capture", { name: "bod" })],
  };
  deepStrictEqual(validatePlan(plan, vocabulary), []);
  deepStrictEqual(scenarioActions(plan)[3], { type: "answerMessageBox", button: "Yes" });
  deepStrictEqual(ScenarioActionSchema.parse({ type: "answerMessageBox", button: "Yes" }), { type: "answerMessageBox", button: "Yes" });
  deepStrictEqual(career(act("click", { control: "rdoKarma" }), act("answerMessageBox", { button: "Yes" })), [
    "action 2 (answerMessageBox): no acting action before it since the last tab selection can show a message box",
  ]);
  deepStrictEqual(career(act("click", { control: "cmdImproveBOD" }), act("selectTab", { name: "Calendar" }), act("answerMessageBox", { button: "Yes" })), [
    "action 3 (answerMessageBox): no acting action before it since the last tab selection can show a message box",
  ]);
  equal(PlanActionSchema.safeParse(act("answerMessageBox", { button: "Maybe" as never })).success, false);
});

test("a karma plan through the expense dialog answers the confirmation its opener shows once the dialog closes", () => {
  const plan: Plan = {
    case: "career-Beta", expect: [],
    actions: [
      act("click", { control: "cmdKarmaGained" }), act("setValue", { control: "nudAmount", value: "5" }), act("setValue", { control: "txtDescription", value: "Run" }),
      act("click", { control: "cmdOK" }), act("answerMessageBox", { button: "Yes" }), act("selectTab", { name: "Calendar" }), act("capture", { name: "karma" }),
    ],
  };
  deepStrictEqual(validatePlan(plan, vocabulary), []);
  deepStrictEqual(validatePlan({ ...plan, actions: [plan.actions[0]!, plan.actions[1]!, act("answerMessageBox", { button: "Yes" }), act("capture", { name: "a" })] }, vocabulary), [
    "action 3 (answerMessageBox): no acting action before it since the last tab selection can show a message box",
  ], "an acting action in the dialog that shows no message box ends the opener's");
});

test("a plan acts on the controls of the user controls its form hosts, listed under the form in the vocabulary", () => {
  const userControl = (name: string, controls: InventoryControl[], bindings: InventoryInteraction[], hosts: string[] = []): InventoryClass => ({
    ...inventoryClass(name, controls), baseType: "UserControl", interactions: bindings, hosts,
  });
  const click = (owner: string, target: string, fields: Partial<InventoryInteraction> = {}): InventoryInteraction => ({
    id: `${owner}.${target}.Click`, target, member: null, event: "Click", handlerType: "System.EventHandler", handler: `${target}_Click`,
    handlerFile: `Chummer/${owner}.cs`, handlerLine: 10, designerLine: 1, opens: [], prompts: [], effects: [], closes: false, ...fields,
  });
  const button = (name: string) => inventoryControl(name, "System.Windows.Forms.Button", "Button");
  const shows = [{ id: "\"Sure?\"", text: "Sure?", keys: [], ambiguous: false }];
  const inventory: SourceInventory = {
    schemaVersion: 5, sourceSha256: "a".repeat(64), languageSha256: null, totals: { classes: 8, controls: 9, interactions: 3 },
    classes: [
      { ...inventoryClass("frmCareer", [inventoryControl("tabSkills", "System.Windows.Forms.TabPage", "TabPage", { text: "Skills" })]), interactions: [], hosts: ["PetControl", "SkillControl", "SpiritControl"] },
      { ...inventoryClass("frmCreate", [button("cmdAddSpirit")]), interactions: [], hosts: ["SkillControl"] },
      userControl("SkillControl", [button("cmdImproveSkill"), inventoryControl("lblSkillName", "System.Windows.Forms.Label", "Label")], [click("SkillControl", "cmdImproveSkill", { prompts: shows })]),
      userControl("SpiritControl", [button("cmdBind")], [click("SpiritControl", "cmdBind", { effects: ["Process.Start"] })]),
      userControl("PetControl", [button("cmdDeletePet")], [], ["ContactControl", "PrintControl"]),
      userControl("ContactControl", [button("cmdDeleteContact")], [click("ContactControl", "cmdDeleteContact", { prompts: shows })]),
      userControl("PrintControl", [button("cmdPrint")], [], ["NotesControl"]),
      userControl("NotesControl", [button("cmdEditNotes")], []),
    ],
  };
  const scope: Scope = {
    path: "scope.json", sha256: "c".repeat(64), deferredEvents: {},
    classes: {
      frmCareer: { scope: "active", reason: "the career form" }, frmCreate: { scope: "active", reason: "the build form" },
      SkillControl: { scope: "active", reason: "a skill row" }, SpiritControl: { scope: "active", reason: "a spirit row" },
      PetControl: { scope: "active", reason: "a pet row" }, ContactControl: { scope: "active", reason: "a contact row" },
      PrintControl: { scope: "deferred", reason: "prints the character" }, NotesControl: { scope: "active", reason: "the notes of a row" },
    },
  };
  const manifest = buildCoverageManifest({ inventory, scope, scopePath: scope.path, plan: [], runs: [] });
  const built = buildPlanVocabulary(inventory, manifest, [{ key: "Tab_Skills", text: "Skills" }]);
  const careerForm = built.find((item) => item.name === "frmCareer")!;
  deepStrictEqual(careerForm.hosted.map((item) => [item.name, item.controls.map((entry) => entry.name)]), [
    ["ContactControl", ["cmdDeleteContact"]], ["NotesControl", ["cmdEditNotes"]], ["PetControl", ["cmdDeletePet"]], ["SkillControl", ["cmdImproveSkill", "lblSkillName"]],
    ["SpiritControl", ["cmdBind"]],
  ], "the user controls it hosts and those they host, also through a deferred one, which is not listed itself");
  deepStrictEqual(careerForm.hosted.find((item) => item.name === "SkillControl")!.bindings, [{
    id: "SkillControl.cmdImproveSkill.Click", control: "cmdImproveSkill", event: "Click", opens: [], prompts: true, closes: false, unsafe: null,
  }]);
  deepStrictEqual(built.find((item) => item.name === "frmCreate")!.hosted.map((item) => item.name), ["SkillControl"]);
  const hosting: PlanVocabulary = { ...vocabulary, classes: built };
  const plan = (name: string, ...actions: PlanAction[]) => validatePlan({ case: name, expect: [], actions: [...actions, act("capture", { name: "after" })] }, hosting);

  deepStrictEqual(plan("career-Beta", act("selectTab", { name: "Skills" }), act("click", { control: "cmdImproveSkill" }), act("answerMessageBox", { button: "Yes" })), [],
    "a click on SkillControl's cmdImproveSkill in frmCareer, answering the message box its binding can show");
  deepStrictEqual(plan("career-Beta", act("click", { control: "cmdDeleteContact" }), act("answerMessageBox", { button: "No" })), [], "a user control a hosted one hosts");
  deepStrictEqual(plan("career-Beta", act("click", { control: "lblSkillName" })), ["action 1 (click): lblSkillName of SkillControl, hosted by frmCareer, is a Label, which does not take click"]);
  deepStrictEqual(plan("career-Beta", act("click", { control: "cmdBind" })), ["action 1 (click): it raises the unsafe binding SpiritControl.cmdBind.Click (unsafe: Process.Start)"]);
  deepStrictEqual(plan("career-Beta", act("click", { control: "cmdPrint" })), ["action 1 (click): frmCareer has no control 'cmdPrint'"], "a deferred user control is not listed");
  deepStrictEqual(plan("build-Alpha", act("click", { control: "cmdBind" })), [
    "action 1 (click): frmCreate has no control 'cmdBind'; SpiritControl has one, which frmCreate does not host",
  ], "a control of a user control the build form does not host");
  deepStrictEqual(plan("build-Alpha", act("click", { control: "cmdImproveSkill" })), [], "the build form hosts SkillControl too");
});

test("a plan action the capture runner's case file schema lacks makes the plan invalid", () => {
  const plan: Plan = { case: "career-Beta", expect: [], actions: [act("click", { control: "cmdImproveBOD" }), act("answerMessageBox", { button: "Yes" }), act("capture", { name: "bod" })] };
  deepStrictEqual(validatePlan(plan, { ...vocabulary, caseActions: new Set([...planActionTypes].filter((type) => type !== "answerMessageBox")) }), [
    "action 2 (answerMessageBox): the capture runner's case file schema has no answerMessageBox action",
  ]);
  const real = validatePlan(plan, { ...vocabulary, caseActions: caseFileActions });
  deepStrictEqual(real, caseFileActions.has("answerMessageBox") ? [] : ["action 2 (answerMessageBox): the capture runner's case file schema has no answerMessageBox action"]);
});

function inventoryControl(name: string, type: string, formsType: string, fields: Partial<InventoryControl> = {}): InventoryControl {
  return { name, type, parent: "(self)", line: 1, text: null, tag: null, contextMenu: null, dialogResult: null, dropDownStyle: null, formsType, nodeMenus: [], ...fields };
}

function inventoryClass(name: string, controls: InventoryControl[]): InventoryClass {
  return {
    name, namespace: "Chummer", baseType: "Form", designerFile: `Chummer/${name}.Designer.cs`, codeFile: `Chummer/${name}.cs`, instanceName: name, controls, hosts: [],
    interactions: [{
      id: `${name}.cmdKarmaSplit.Click`, target: "cmdKarmaSplit", member: null, event: "Click", handlerType: "System.EventHandler", handler: "cmdKarmaSplit_Click",
      handlerFile: `Chummer/${name}.cs`, handlerLine: 10, designerLine: 1, opens: [], prompts: [], effects: [], closes: false,
    }],
  };
}

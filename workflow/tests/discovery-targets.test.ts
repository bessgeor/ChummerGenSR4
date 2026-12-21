import { deepStrictEqual, throws } from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { knownLabels, knownTabTexts, readLanguageStrings } from "../src/discovery/known-texts.js";
import { classFiles, rankPriors, scoreFixForTarget } from "../src/discovery/priors.js";
import { computeTargets, type Target, type TargetsDocument } from "../src/discovery/targets.js";
import { SetupError } from "../src/host/setup-error.js";
import { buildCoverageManifest } from "../src/inventory/coverage-manifest.js";
import type { InventoryClass, InventoryControl, InventoryInteraction, SourceInventory } from "../src/inventory/source-inventory-document.js";
import { inventory, languageRoot, manifestWith, scope } from "./discovery-fixtures.js";
import { fixRecord } from "./fix-fixtures.js";

const none = new Set<string>();

function targetsOf(observed: readonly string[], proved: { controls?: readonly string[]; interactions?: readonly string[] } = {}) {
  return computeTargets({
    baselineThread: "wf-1", inventory, manifest: manifestWith(observed),
    provedControls: new Set(proved.controls ?? []), provedInteractions: new Set(proved.interactions ?? []),
  });
}

test("unobserved controls are grouped by class and page chain, and a tab page belongs to its own chain", () => {
  const document = targetsOf(["frmCreate.tabCharacterTabs", "frmCreate.tabSkills", "frmCreate.cmdAdd", "frmCreate.panSkills", "frmCreate.tabStreetGear", "frmCreate.tabStreetGearTabs", "frmCreate.tabLifestyle"]);
  const ids = document.targets.map((target) => target.id);
  deepStrictEqual(ids, [
    "SkillControl#cmdImprove_Click", "SkillControl/-", "frmCreate#cmdAdd_Click", "frmCreate.tabCharacterTabs#selection", "frmCreate.tabStreetGearTabs#selection",
    "frmCreate/-", "frmCreate/tabStreetGear/tabArmor", "frmMain/-",
  ]);
  const armor = document.targets.find((target) => target.id === "frmCreate/tabStreetGear/tabArmor")!;
  deepStrictEqual(armor.controls.map((control) => control.name), ["tabArmor", "lblArmorCost", "lblArmorAvail"]);
  deepStrictEqual(armor.pages, [
    { tabControl: "tabCharacterTabs", page: "tabStreetGear", text: "Street Gear" }, { tabControl: "tabStreetGearTabs", page: "tabArmor", text: "Armor" },
  ]);
  deepStrictEqual([armor.kind, armor.mode, armor.tabControl], ["controls", "build", null]);
  deepStrictEqual(document.targets.find((target) => target.id === "frmCreate/-")!.controls.map((control) => control.name), ["lblKarma"]);
  deepStrictEqual(document.targets.find((target) => target.id === "SkillControl/-")!.mode, null);
});

test("a tab control with an unexercised selection binding is a selection target with its pages", () => {
  const selection = targetsOf([]).targets.find((target) => target.id === "frmCreate.tabStreetGearTabs#selection")!;
  deepStrictEqual(selection.kind, "selection");
  deepStrictEqual(selection.interactions, ["frmCreate.tabStreetGearTabs.SelectedIndexChanged"]);
  deepStrictEqual(selection.tabControl, { name: "tabStreetGearTabs", pages: [{ name: "tabLifestyle", text: "Lifestyle" }, { name: "tabArmor", text: "Armor" }] });
  deepStrictEqual(selection.pages, [{ tabControl: "tabCharacterTabs", page: "tabStreetGear", text: "Street Gear" }]);
});

test("deferred classes and events are no targets, and exercised bindings are none", () => {
  const manifest = manifestWith([], [["frmCreate.tabCharacterTabs.SelectedIndexChanged", { case: "build-Alpha", from: "common", to: "skills", fromPage: "Common", toPage: "Skills" }]]);
  const document = computeTargets({ baselineThread: "wf-1", inventory, manifest, provedControls: none, provedInteractions: none });
  deepStrictEqual(document.outOfReach, { total: 0, events: [], types: [] });
  deepStrictEqual(document.targets.some((target) => target.class === "frmSelectGear" || target.id === "frmCreate.tabCharacterTabs#selection"), false);
  deepStrictEqual(document.sourceSha256, inventory.sourceSha256);
});

function formControl(name: string, type: string, parent: string | null, extra: Partial<InventoryControl> = {}): InventoryControl {
  return { name, type: `System.Windows.Forms.${type}`, parent, line: 1, text: null, tag: null, contextMenu: null, dialogResult: null, dropDownStyle: null, formsType: type, nodeMenus: [], ...extra };
}

function binding(className: string, target: string | null, event: string, handler: string): InventoryInteraction {
  return {
    id: `${className}.${target ?? "(self)"}.${event}`, target, member: null, event, handlerType: "System.EventHandler", handler,
    handlerFile: `Chummer/${className}.cs`, handlerLine: 1, designerLine: 1, opens: [], prompts: [], effects: [], closes: false,
  };
}

/**
 * A career form with two karma buttons of one handler and a label on its attributes page, gear and armor trees on their pages
 * whose nodes carry a menu, a button with a menu of its own, and a container with two panels; the main window's menu gets an item.
 */
const career: InventoryClass = {
  name: "frmCareer", namespace: "Chummer", baseType: "Form", designerFile: "Chummer/frmCareer.Designer.cs", codeFile: "Chummer/frmCareer.cs", instanceName: "frmCareer", hosts: [],
  controls: [
    formControl("tabCharacterTabs", "TabControl", "(self)"),
    formControl("tabAttributes", "TabPage", "tabCharacterTabs", { text: "Attributes" }),
    formControl("tabGear", "TabPage", "tabCharacterTabs", { text: "Gear" }),
    formControl("tabArmor", "TabPage", "tabCharacterTabs", { text: "Armor" }),
    formControl("treArmor", "TreeView", "tabArmor", { nodeMenus: ["cmsGear"] }),
    formControl("cmdImproveBOD", "Button", "tabAttributes", { type: "Chummer.SplitButton" }),
    formControl("cmdImproveAGI", "Button", "tabAttributes"),
    formControl("lblBOD", "Label", "tabAttributes", { text: "Body" }),
    formControl("treGear", "TreeView", "tabGear", { nodeMenus: ["cmsGear"] }),
    formControl("cmsGear", "ContextMenuStrip", null),
    formControl("tsGearSell", "ToolStripMenuItem", "cmsGear", { text: "&Sell Item" }),
    formControl("tsGearNested", "ToolStripMenuItem", "tsGearSell", { text: "Nested" }),
    formControl("cmdDeleteGear", "Button", "tabGear", { contextMenu: "cmsDeleteGear" }),
    formControl("cmsDeleteGear", "ContextMenuStrip", null),
    formControl("tsDeleteSell", "ToolStripMenuItem", "cmsDeleteGear", { text: "Sell" }),
    formControl("splitPanels", "SplitContainer", "tabGear"),
  ],
  interactions: [
    binding("frmCareer", "cmdImproveBOD", "Click", "cmdImproveBOD_Click"),
    binding("frmCareer", "cmdImproveAGI", "Click", "cmdImproveBOD_Click"),
    binding("frmCareer", "lblBOD", "Click", "lblBOD_Click"),
    binding("frmCareer", "cmdImproveBOD", "MouseUp", "cmdImproveBOD_MouseUp"),
    binding("frmCareer", "treGear", "AfterSelect", "treGear_AfterSelect"),
    binding("frmCareer", "treGear", "DragDrop", "treGear_DragDrop"),
    binding("frmCareer", "cmsGear", "Opening", "cmsGear_Opening"),
    binding("frmCareer", "tsGearSell", "Click", "tsGearSell_Click"),
    binding("frmCareer", "tsGearNested", "Click", "tsGearNested_Click"),
    binding("frmCareer", "cmdDeleteGear", "Click", "cmdDeleteGear_Click"),
    binding("frmCareer", "tsDeleteSell", "Click", "tsDeleteSell_Click"),
    binding("frmCareer", null, "FormClosing", "frmCareer_FormClosing"),
    { ...binding("frmCareer", "splitPanels", "Click", "splitPanels_Panel1_Click"), id: "frmCareer.splitPanels.Panel1.Click", member: "Panel1" },
  ],
};

const reachInventory: SourceInventory = {
  ...inventory,
  classes: [
    ...inventory.classes.map((item) => item.name !== "frmMain" ? item : {
      ...item, interactions: [...item.interactions, binding("frmMain", "mnuFile", "Click", "mnuFile_Click")],
    }),
    career,
  ],
};

function careerTargets(provedInteractions: ReadonlySet<string> = none): TargetsDocument {
  const manifest = buildCoverageManifest({
    inventory: reachInventory, scope: { ...scope, classes: { ...scope.classes, frmCareer: { scope: "active", reason: "career form" } } }, scopePath: scope.path, plan: [], runs: [],
  });
  return computeTargets({ baselineThread: "wf-1", inventory: reachInventory, manifest, provedControls: none, provedInteractions });
}

test("a karma button's click is a target of its handler, with every control that handler handles and the page that holds them", () => {
  const karma = careerTargets().targets.find((target) => target.id === "frmCareer#cmdImproveBOD_Click")!;
  deepStrictEqual(karma, {
    id: "frmCareer#cmdImproveBOD_Click", kind: "handler", class: "frmCareer", mode: "career",
    pages: [{ tabControl: "tabCharacterTabs", page: "tabAttributes", text: "Attributes" }],
    controls: [{ name: "cmdImproveBOD", type: "Chummer.SplitButton", text: null }, { name: "cmdImproveAGI", type: "System.Windows.Forms.Button", text: null }],
    tabControl: null,
    interactions: ["frmCareer.cmdImproveBOD.Click", "frmCareer.cmdImproveAGI.Click"], prompts: [],
  });
});

test("a drop-down list's text change is out of reach, since it takes no setValue; an editable combo box's is a target", () => {
  const combos: InventoryClass = {
    ...career,
    controls: [formControl("cboList", "ComboBox", "(self)", { dropDownStyle: "DropDownList" }), formControl("cboName", "ComboBox", "(self)")],
    interactions: [
      binding("frmCareer", "cboList", "TextChanged", "cboList_TextChanged"),
      binding("frmCareer", "cboList", "SelectedIndexChanged", "cboList_SelectedIndexChanged"),
      binding("frmCareer", "cboName", "TextChanged", "cboName_TextChanged"),
    ],
  };
  const comboInventory: SourceInventory = { ...inventory, classes: [...inventory.classes, combos] };
  const manifest = buildCoverageManifest({
    inventory: comboInventory, scope: { ...scope, classes: { ...scope.classes, frmCareer: { scope: "active", reason: "career form" } } }, scopePath: scope.path, plan: [], runs: [],
  });
  const document = computeTargets({ baselineThread: "wf-1", inventory: comboInventory, manifest, provedControls: none, provedInteractions: none });
  deepStrictEqual(
    document.targets.filter((target) => target.kind === "handler" && target.class === "frmCareer").map((target) => target.id),
    ["frmCareer#cboList_SelectedIndexChanged", "frmCareer#cboName_TextChanged"],
  );
  deepStrictEqual(document.outOfReach, { total: 1, events: [{ event: "TextChanged", count: 1 }], types: [{ type: "ComboBox", count: 1 }] });
});

test("a node menu's item and opening are targets on the pages every tree that opens the menu shares; a designer menu's on its control's page", () => {
  const targets = careerTargets().targets;
  const sell = targets.find((target) => target.id === "frmCareer#tsGearSell_Click")!;
  deepStrictEqual([sell.kind, sell.interactions, sell.controls], [
    "handler", ["frmCareer.tsGearSell.Click"], [{ name: "tsGearSell", type: "System.Windows.Forms.ToolStripMenuItem", text: "&Sell Item" }],
  ]);
  // The code gives the menu to the nodes of both trees, which lie on different pages.
  deepStrictEqual(sell.pages, []);
  deepStrictEqual(targets.find((target) => target.id === "frmCareer#tsDeleteSell_Click")!.pages, [{ tabControl: "tabCharacterTabs", page: "tabGear", text: "Gear" }]);
  deepStrictEqual(targets.find((target) => target.id === "frmCareer#cmsGear_Opening")!.interactions, ["frmCareer.cmsGear.Opening"]);
  deepStrictEqual(targets.find((target) => target.id === "frmCareer#treGear_AfterSelect")!.interactions, ["frmCareer.treGear.AfterSelect"]);
  deepStrictEqual(targets.find((target) => target.id === "frmCareer#cmdDeleteGear_Click")!.interactions, ["frmCareer.cmdDeleteGear.Click"]);
});

test("a label's click, a main menu item, a nested menu item, a member's and a class's own events are out of reach by event and type", () => {
  const document = careerTargets();
  const ids = document.targets.flatMap((target) => target.interactions);
  for (const id of ["frmCareer.lblBOD.Click", "frmMain.mnuFile.Click", "frmCareer.tsGearNested.Click", "frmCareer.cmdImproveBOD.MouseUp", "frmCareer.treGear.DragDrop",
    "frmCareer.splitPanels.Panel1.Click", "frmCareer.(self).FormClosing"]) {
    deepStrictEqual(ids.includes(id), false, id);
  }
  deepStrictEqual(document.outOfReach, {
    total: 7,
    events: [{ event: "Click", count: 4 }, { event: "DragDrop", count: 1 }, { event: "FormClosing", count: 1 }, { event: "MouseUp", count: 1 }],
    types: [
      { type: "Button", count: 1 }, { type: "Form", count: 1 }, { type: "Label", count: 1 }, { type: "SplitContainer", count: 1 },
      { type: "ToolStripMenuItem", count: 2 }, { type: "TreeView", count: 1 },
    ],
  });
});

test("a provable binding the registry proved is covered, and its handler's target keeps the rest", () => {
  const document = careerTargets(new Set(["frmCareer.cmdImproveBOD.Click", "frmCareer.cmdDeleteGear.Click"]));
  const karma = document.targets.find((target) => target.id === "frmCareer#cmdImproveBOD_Click")!;
  deepStrictEqual([karma.interactions, karma.controls.map((control) => control.name)], [["frmCareer.cmdImproveAGI.Click"], ["cmdImproveAGI"]]);
  deepStrictEqual(document.targets.some((target) => target.id === "frmCareer#cmdDeleteGear_Click"), false);
  deepStrictEqual(document.coveredByRegistry.interactions, 2);
});

test("what the registry proved for this source is covered, and a target left with nothing is dropped", () => {
  const document = targetsOf(["frmCreate.tabCharacterTabs"], {
    controls: ["frmCreate.lblKarma", "frmCreate.lblArmorCost"], interactions: ["frmCreate.tabStreetGearTabs.SelectedIndexChanged"],
  });
  deepStrictEqual(document.targets.some((target) => target.id === "frmCreate/-" || target.id === "frmCreate.tabStreetGearTabs#selection"), false);
  deepStrictEqual(document.targets.find((target) => target.id === "frmCreate/tabStreetGear/tabArmor")!.controls.map((control) => control.name), ["tabArmor", "lblArmorAvail"]);
  deepStrictEqual(document.coveredByRegistry, { controls: 2, interactions: 1 });
});

test("known tab texts are designer texts, Tab_ strings and the baseline's proven pages of the class; labels add every string", () => {
  const root = languageRoot([["Tab_Initiation", "Initiation"], ["Label_Karma", "Karma &amp; Nuyen"], ["String_BP", "BP"]]);
  const strings = readLanguageStrings(root);
  const manifest = manifestWith([], [["frmCreate.tabCharacterTabs.SelectedIndexChanged", { case: "build-Alpha", from: "common", to: "skills", fromPage: "Common", toPage: "Skills" }]]);
  deepStrictEqual(knownTabTexts("frmCreate", inventory, manifest, strings), ["Armor", "Common", "Initiation", "Lifestyle", "Skills", "Street Gear"]);
  const labels = knownLabels(inventory, manifest, strings);
  deepStrictEqual(["Karma & Nuyen", "BP", "Cost:", "File"].every((label) => labels.includes(label)), true);
  deepStrictEqual(labels.includes("Skills"), true);
  throws(() => knownTabTexts("frmNone", inventory, manifest, strings), SetupError);
});

test("a reachable class's designer texts are known labels, a deferred class's are not", () => {
  const strings = readLanguageStrings(languageRoot([["String_BP", "BP"]]));
  const named = { ...inventory, classes: inventory.classes.map((item) => (item.name !== "frmSelectGear" ? item : {
    ...item, controls: item.controls.map((control) => ({ ...control, text: "Add Gear Now" })),
  })) };
  const manifest = manifestWith([]);
  deepStrictEqual(knownLabels(named, manifest, strings).includes("Add Gear Now"), false);
  const reachable = { ...manifest, classes: manifest.classes.map((item) => (item.name !== "frmSelectGear" ? item : { ...item, scope: "reachable" as const, entries: ["frmCreate.cmdAdd.Click"] })) };
  deepStrictEqual(knownLabels(named, reachable, strings).includes("Add Gear Now"), true);
});

test("a missing language file or one without strings is a setup error", () => {
  throws(() => readLanguageStrings(mkdtempSync(join(tmpdir(), "discovery-nolang-"))), (error: Error) => error instanceof SetupError && /does not exist/.test(error.message));
  throws(() => readLanguageStrings(languageRoot([])), (error: Error) => error instanceof SetupError && /holds no string/.test(error.message));
});

function traits(target: Target) {
  const item = inventory.classes.find((entry) => entry.name === target.class)!;
  return { target, classFiles: classFiles(item), fixtureCases: ["build-Diego", "build-rigger"] };
}

test("a fix scores 3 for the target class's files, 1 per fixture case of the mode and up to 4 for shared words", () => {
  const armor = targetsOf([]).targets.find((target) => target.id === "frmCreate/tabStreetGear/tabArmor")!;
  const fix = fixRecord({ files: ["Chummer\\frmCreate.Designer.cs"], members: [{ case: "build-Diego", capture: "street-gear-armor", ocr: "Armor Cost: 500" }] });
  const scored = scoreFixForTarget(traits(armor), fix);
  deepStrictEqual(scored.reasons[0], "changes Chummer\\frmCreate.Designer.cs");
  deepStrictEqual(scored.reasons[1], "case build-Diego");
  deepStrictEqual(/^words armor, cost \(Jaccard 0\.\d\d\)$/.test(scored.reasons[2]!), true);
  deepStrictEqual(scored.score > 4 && scored.score < 8, true);
  deepStrictEqual(scoreFixForTarget(traits(armor), fixRecord({ files: ["Chummer/frmMain.cs"], members: [{ case: "career-X", capture: "common", ocr: null }] })), { score: 0, reasons: [] });
});

test("priors are the best three fixes, each by the target it relates to most", () => {
  const targets = targetsOf([]).targets.map(traits);
  const fix = (name: string, files: string[], ocr: string | null) => ({ name, folder: join("archive", name), record: fixRecord({ files, members: [{ case: "career-X", capture: "common", ocr }] }) });
  const ranked = rankPriors(targets, [
    fix("2026-10-01-fix-a", ["Chummer/frmMain.cs"], null), fix("2026-10-01-fix-b", ["Chummer/frmCreate.cs"], null),
    fix("2026-10-01-fix-c", ["Chummer/frmCreate.cs"], "Armor"), fix("2026-10-01-fix-d", ["Chummer/SkillControl.cs"], null), fix("2026-10-01-fix-e", ["Chummer/frmCreate.cs"], null),
  ]);
  deepStrictEqual(ranked.map((item) => [item.name, item.target]), [
    ["2026-10-01-fix-c", "frmCreate.tabStreetGearTabs#selection"], ["2026-10-01-fix-a", "frmMain/-"], ["2026-10-01-fix-b", "frmCreate#cmdAdd_Click"],
  ]);
});

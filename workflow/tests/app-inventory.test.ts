import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { compiledSourcePaths, processGit } from "../src/diagnosis/source-snapshot.js";
import { countedPrompts } from "../src/discovery/targets.js";
import { readLanguageStrings } from "../src/inventory/language-strings.js";
import { checkScope, readScope } from "../src/inventory/scope.js";
import { SourceInventorySchema } from "../src/inventory/source-inventory-document.js";
import { buildSourceInventory } from "../src/inventory/source-inventory.js";
import { promptMatches } from "../src/inventory/tree-matching.js";
import { projectRoot } from "../src/project-root.js";

// What the inventory says of the project's own app; its other tests bring a source of their own.
const app = buildSourceInventory(
  projectRoot,
  compiledSourcePaths(projectRoot, processGit(projectRoot)),
);

test("every designer class of the app parses and every handler is found", () => {
  const inventory = SourceInventorySchema.parse(app);
  ok(inventory.classes.length >= 60, `only ${inventory.classes.length} classes`);
  for (const name of ["frmMain", "frmCreate", "frmCareer", "SkillControl"])
    ok(
      inventory.classes.some((item) => item.name === name),
      `${name} is missing`,
    );
  const create = inventory.classes.find((item) => item.name === "frmCreate")!;
  equal(create.controls.find((item) => item.name === "tabSkills")?.parent, "tabCharacterTabs");
  ok(
    create.interactions.some(
      (item) => item.id === "frmCreate.tabStreetGearTabs.SelectedIndexChanged",
    ),
  );
  // The character forms create one user control per skill, contact and the like in their code.
  const rows = [
    "ContactControl",
    "PetControl",
    "PowerControl",
    "SkillControl",
    "SkillGroupControl",
    "SpiritControl",
  ];
  deepStrictEqual(inventory.classes.find((item) => item.name === "frmCareer")!.hosts, rows);
  deepStrictEqual(create.hosts, rows);
});

test("the committed scope file declares exactly the app's classes", () => {
  const path = join(projectRoot, "parity", "inventory", "scope.json");
  checkScope(readScope(path), app, path);
});

test("effects, prompts, opened dialogs, node menus and the committed scope's reachable classes", () => {
  const find = (id: string) =>
    app.classes.flatMap((item) => item.interactions).find((item) => item.id === id);
  ok(find("frmCareer.tsbSave.Click")?.effects.includes("SaveFileDialog"));
  ok(find("frmCareer.tsbPrint.Click")?.effects.includes("frmViewer"));
  ok(find("frmCareer.mnuFileClose.Click")?.effects.includes("Close"));
  deepStrictEqual(find("frmCareer.cmdKarmaGained.Click")?.effects, []);
  ok(find("frmCareer.cmdKarmaGained.Click")?.opens.includes("frmExpense"));
  ok((find("frmCareer.cmdKarmaGained.Click")?.prompts.length ?? 0) > 0);
  ok(find("frmCareer.cmdAddGear.Click")?.opens.includes("frmSelectGear"));
  ok(
    find("ContactControl.cmdDelete.Click")?.prompts.some(
      (prompt) => prompt.id === "Message_DeleteContact",
    ),
    "its DeleteContact event's subscriber asks for confirmation",
  );
  ok(
    app.classes
      .find((item) => item.name === "frmUpdate")!
      .interactions.some(
        (item) => item.effects.includes("WebClient") || item.effects.includes("HttpWebRequest"),
      ),
  );
  const career = app.classes.find((item) => item.name === "frmCareer")!;
  ok(
    career.controls.find((item) => item.name === "treQualities")?.nodeMenus.includes("cmsQuality"),
  );
  equal(
    find("frmSelectGear.cmdOK.Click")?.closes,
    true,
    "its AcceptForm sets the dialog's DialogResult",
  );
  equal(find("frmCareer.cmdAddGear.Click")?.closes, false);
  equal(
    app.classes
      .find((item) => item.name === "frmSelectGear")!
      .controls.find((item) => item.name === "cmdCancel")?.dialogResult,
    "Cancel",
  );

  const path = join(projectRoot, "parity", "inventory", "scope.json");
  const reach = checkScope(readScope(path), app, path);
  ok(reach.reachable.get("frmExpense")?.includes("frmCareer.cmdKarmaGained.Click"));
  ok(reach.reachable.has("frmSelectQuality"));
  ok(
    reach.reachable.has("frmDiceRoller"),
    "a skill row's dice button raises an event the career form answers by opening the dice roller",
  );
  for (const name of [
    "frmAbout",
    "frmUpdate",
    "frmViewer",
    "frmPrintMultiple",
    "frmExport",
    "frmOptions",
  ])
    equal(reach.reachable.has(name), false, `${name} stays deferred`);
  ok(reach.unsafe.get("frmCareer.tsbSave.Click")?.startsWith("unsafe: "));
});

test("cmdImproveBOD_Click asks for the karma warning and its confirmation only, and the cyberzombie requirements match their added lines", () => {
  const of = (id: string) =>
    app.classes
      .find((item) => item.name === "frmCareer")!
      .interactions.find((item) => item.id === id)!.prompts;
  const strings = new Map(readLanguageStrings(projectRoot).map((entry) => [entry.key, entry.text]));
  deepStrictEqual(countedPrompts(of("frmCareer.cmdImproveBOD.Click")), [
    {
      id: "Message_ConfirmKarmaExpense",
      text: strings.get("Message_ConfirmKarmaExpense")!,
      keys: ["Message_ConfirmKarmaExpense"],
      ambiguous: false,
    },
    {
      id: "Message_NotEnoughKarma",
      text: strings.get("Message_NotEnoughKarma")!,
      keys: ["Message_NotEnoughKarma"],
      ambiguous: false,
    },
  ]);
  const cyberzombie = countedPrompts(of("frmCareer.mnuSpecialCyberzombie.Click"));
  deepStrictEqual(
    cyberzombie.map((prompt) => prompt.id),
    ["Message_CyberzombieConfirm", "Message_CyberzombieRequirements + …"],
  );
  deepStrictEqual(cyberzombie[1]!.keys, [
    "Message_CyberzombieRequirements",
    "Message_CyberzombieRequirementsEssence",
    "Message_CyberzombieRequirementsStimulator",
  ]);
  const box = cyberzombie[1]!.keys.map((key) => strings.get(key)!).join("\n\t");
  ok(promptMatches(cyberzombie[1]!.text, box), box);
  // Its confirmations are filled with .Replace where they are passed on.
  deepStrictEqual(
    countedPrompts(of("frmCareer.chkJoinGroup.CheckedChanged")).map((prompt) => prompt.id),
    [
      "Message_ConfirmKarmaExpenseJoinGroup",
      "Message_ConfirmKarmaExpenseJoinNetwork",
      "Message_ConfirmKarmaExpenseLeaveGroup",
      "Message_ConfirmKarmaExpenseLeaveNetwork",
      "Message_NotEnoughKarma",
    ],
  );
});

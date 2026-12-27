import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { readCharacterFacts } from "../src/discovery/character-facts.js";
import { projectRoot } from "../src/project-root.js";

const fixturesFolder = join(projectRoot, "parity", "fixtures", "characters");

test("the facts of the project's characters are read from the files the app saved, also in UTF-16", () => {
  deepStrictEqual(readCharacterFacts(join(fixturesFolder, "Шпала - карьера.chum")), {
    mode: "career",
    karma: 12,
    nuyen: 11025,
    buildMethod: "BP",
    buildPoints: 400,
    magicEnabled: true,
    resonanceEnabled: false,
    metatype: "Elf",
    initiationPageShown: true,
  });
  deepStrictEqual(readCharacterFacts(join(fixturesFolder, "technotest - career.chum")), {
    mode: "career",
    karma: 1,
    nuyen: 60,
    buildMethod: "BP",
    buildPoints: 400,
    magicEnabled: false,
    resonanceEnabled: true,
    metatype: "Elf",
    initiationPageShown: true,
  });
  deepStrictEqual(readCharacterFacts(join(fixturesFolder, "Diego_v_alpha2_by_bessgeor.chum")), {
    mode: "build",
    karma: 0,
    nuyen: 0,
    buildMethod: "BP",
    buildPoints: 400,
    magicEnabled: true,
    resonanceEnabled: false,
    metatype: "Elf",
    initiationPageShown: false,
  });
});

test("the facts of a character with optional rules name the rules its settings file turns on", () => {
  const technomancer = readCharacterFacts(join(fixturesFolder, "technomancer_optional.chum"));
  strictEqual(technomancer.initiationPageShown, true);
  for (const rule of [
    "allowskilldicerolling",
    "alternatecomplexformcost",
    "armordegredation",
    "breakskillgroupsincreatemode",
  ])
    ok(technomancer.rulesOn!.includes(rule), rule);
  ok(!technomancer.rulesOn!.includes("allowbiowaresuites"));
  strictEqual(
    readCharacterFacts(join(fixturesFolder, "ai_optional.chum")).metatype,
    "Metasapient A.I.",
  );
  const mage = readCharacterFacts(join(fixturesFolder, "mage_karma_optional.chum"));
  deepStrictEqual([mage.buildMethod, mage.initiationPageShown], ["Karma", true]);
  strictEqual(
    readCharacterFacts(join(fixturesFolder, "ai_optional_career.chum")).initiationPageShown,
    false,
  );
});

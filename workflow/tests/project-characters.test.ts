import { deepStrictEqual, ok, rejects, strictEqual } from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { projectBlockFiles } from "../src/blocks/block-lists.js";
import { blockFactsReader } from "../src/discovery/fixture-facts.js";
import { harnessRoot } from "../src/harness-root.js";
import { SetupError } from "../src/host/setup-error.js";
import { isOwnProject, projectRoot } from "../src/project-root.js";
import { repairableFiles } from "../src/self/self-scope.js";

const fixturesFolder = join(projectRoot, "parity", "fixtures", "characters");
/** The project's own reader, started as discovery starts it. */
const readFacts = blockFactsReader(harnessRoot, projectRoot);
const factsOf = async (...paths: string[]) =>
  readFacts(paths.map((path) => ({ path, original: path })));
/** The facts of one of the project's characters. */
const factsOfFixture = async (file: string) => (await factsOf(join(fixturesFolder, file)))[0]!;

test("the facts of the project's characters are read from the files the app saved, also in UTF-16", async () => {
  deepStrictEqual(await factsOfFixture("Шпала - карьера.chum"), {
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
  deepStrictEqual(await factsOfFixture("technotest - career.chum"), {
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
  deepStrictEqual(await factsOfFixture("Diego_v_alpha2_by_bessgeor.chum"), {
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

test("the facts of a character with optional rules name the rules its settings file turns on", async () => {
  const technomancer = await factsOfFixture("technomancer_optional.chum");
  strictEqual(technomancer["initiationPageShown"], true);
  for (const rule of [
    "allowskilldicerolling",
    "alternatecomplexformcost",
    "armordegredation",
    "breakskillgroupsincreatemode",
  ])
    ok((technomancer["rulesOn"] as string[]).includes(rule), rule);
  ok(!(technomancer["rulesOn"] as string[]).includes("allowbiowaresuites"));
  strictEqual(
    (await factsOfFixture("ai_optional.chum"))["metatype"],
    "Metasapient A.I.",
  );
  const mage = await factsOfFixture("mage_karma_optional.chum");
  deepStrictEqual([mage["buildMethod"], mage["initiationPageShown"]], ["Karma", true]);
  strictEqual(
    (await factsOfFixture("ai_optional_career.chum"))["initiationPageShown"],
    false,
  );
});

/** A character that is written for these tests. */
const made = `<?xml version="1.0" encoding="utf-8"?>
<character>
\t<karma>25</karma>
\t<created>False</created>
\t<nuyen>1500</nuyen>
\t<qualities><quality><bp>5</bp></quality></qualities>
\t<bp>400</bp>
\t<buildmethod>Karma</buildmethod>
\t<magenabled>True</magenabled>
\t<resenabled>False</resenabled>
</character>
`;
const madeFacts = {
  mode: "build", karma: 25, nuyen: 1500, buildMethod: "Karma", buildPoints: 400,
  magicEnabled: true, resonanceEnabled: false,
};

const folder = mkdtempSync(join(tmpdir(), "project-characters-"));
after(() => rmSync(folder, { recursive: true, force: true }));
function write(name: string, text: string, encoding: "utf8" | "utf16le" = "utf8"): string {
  const path = join(folder, name);
  writeFileSync(path, text, encoding);
  return path;
}

test("facts come from the elements under the root, in the order of the files", async () => {
  // A nested <bp> before the root's own one is not the character's build points.
  const plain = write("plain.chum", made);
  const wide = write("wide.chum", `\uFEFF${made.replace(">25<", ">3<")}`, "utf16le");
  deepStrictEqual(await factsOf(wide, plain), [{ ...madeFacts, karma: 3 }, madeFacts]);
});

test("files that do not say what a character file says are a setup error naming each", async () => {
  const wrong = [
    ["nested.chum", "\t<bp>400</bp>\n", "", "has no <bp> under its root element"],
    ["odd.chum", ">25<", ">2.5<", "has <karma>2.5</karma>, which is not a whole number"],
    ["flag.chum", ">False</c", ">yes</c", "has <created>yes</created>, which is neither True nor"],
    [
      "lost.chum", "<karma>", "<settings>none.xml</settings><karma>",
      "names the settings file none.xml, which is not in",
    ],
  ] as const;
  const paths = wrong.map(([name, from, to]) => write(name, made.replace(from, to)));
  await rejects(factsOf(write("right.chum", made), ...paths), (error: Error) => {
    ok(error instanceof SetupError);
    for (const [name, , , problem] of wrong)
      ok(error.message.includes(`${join(folder, name)} ${problem}`), error.message);
    strictEqual(error.message.split("\n").length, wrong.length);
    return true;
  });
});

test("a copy is read with the settings file beside its original", async () => {
  const [settings, characters] = [join(folder, "settings"), join(folder, "characters")];
  for (const path of [settings, characters]) mkdirSync(path);
  writeFileSync(
    join(settings, "house.xml"),
    "<settings><morekarma>True</morekarma><other>False</other></settings>",
  );
  const copy = write("copy.chum", made.replace("<karma>", "<settings>house.xml</settings><karma>"));
  const [facts] = await readFacts([{ path: copy, original: join(characters, "one.chum") }]);
  deepStrictEqual(facts, { ...madeFacts, rulesOn: ["morekarma"] });
});

test("the loop may repair the reader, since it judges nothing, while it lies in its repository", () => {
  const reader = "workflow/blocks/character-facts.mjs";
  deepStrictEqual(projectBlockFiles(harnessRoot, projectRoot), { judging: [], others: [reader] });
  strictEqual(repairableFiles.includes(reader), isOwnProject(projectRoot));
});

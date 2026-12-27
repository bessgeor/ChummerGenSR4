import { deepEqual, rejects } from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { projectBlocksFolder } from "../src/blocks/block-lists.js";
import { blockFactsReader } from "../src/discovery/fixture-facts.js";
import { SetupError } from "../src/host/setup-error.js";

const work = mkdtempSync(join(tmpdir(), "fixture-facts-"));
after(() => rmSync(work, { recursive: true, force: true }));

let count = 0;
/** Reads two files with a project's block that answers with `rest`, written as code. */
function read(rest: string) {
  const project = join(work, String(++count));
  const folder = projectBlocksFolder(project);
  mkdirSync(folder, { recursive: true });
  const block = {
    name: "facts", does: "Reads.", places: ["read-fixtures"], command: ["node", "facts.mjs"],
    files: ["facts.mjs"], minutes: 1,
  };
  writeFileSync(join(folder, "blocks.json"), JSON.stringify({ schemaVersion: 1, blocks: [block] }));
  writeFileSync(join(folder, "facts.mjs"), `
    import { readFileSync, writeFileSync } from "node:fs";
    const { input } = JSON.parse(readFileSync(process.argv[2], "utf8"));
    writeFileSync(process.argv[3], JSON.stringify(
      { schemaVersion: 1, outcome: "passed", findings: [], proof: [], ...${rest} }));`);
  const files = ["a", "b"].map((name) => ({ path: name, original: `from/${name}` }));
  return blockFactsReader(project, project)(files);
}

const refused = (message: RegExp) => (error: unknown) =>
  error instanceof SetupError && message.test(error.message);

test("a project's own names for its facts are kept, in the order of the files", async () => {
  deepEqual(await read("{ output: { facts: input.files } }"), [
    { path: "a", original: "from/a" }, { path: "b", original: "from/b" },
  ]);
});

test("a reader that finds a fault or gives something else is a setup error", async () => {
  const failed = '{ outcome: "failed", findings: [{ says: "a is empty" }, { says: "b, too" }] }';
  await rejects(read(failed), refused(/^a is empty\nb, too$/));
  await rejects(read("{ output: { facts: [input.files[0]] } }"), refused(/of 1 files, not of 2/));
  await rejects(read("{ output: { facts: [{}, {}] } }"), refused(/gave no facts/));
  await rejects(read("{}"), refused(/gave no facts/));
  const bare = blockFactsReader(join(work, "none"), join(work, "none"));
  await rejects(bare([]), refused(/lists no block for read-fixtures/));
});

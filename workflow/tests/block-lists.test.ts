import { deepEqual, equal, throws } from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  blockFor, coreBlocks, isJudging, onlyBlockFor, packFolder, projectBlockFiles,
  projectBlocksFolder, readBlocks,
} from "../src/blocks/block-lists.js";
import { blockPlaces } from "../src/blocks/envelope.js";
import { SetupError } from "../src/host/setup-error.js";
import { outsideScope } from "../src/self/self-scope.js";

const work = mkdtempSync(join(tmpdir(), "block-lists-"));
after(() => rmSync(work, { recursive: true, force: true }));

const entry = (name: string, change: object = {}) => ({
  name, does: "Checks something.", places: ["check-task"], command: ["node", "check.mjs"],
  files: ["check.mjs"], minutes: 1, ...change,
});

let count = 0;
/** A harness with packs and a project, each with the entries of its list. */
function homes(packs: Record<string, object[]>, own: object | null) {
  const root = join(work, String(++count));
  const [harness, project] = [join(root, "harness"), join(root, "project")];
  const write = (folder: string, list: object) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "check.mjs"), "");
    writeFileSync(join(folder, "blocks.json"), JSON.stringify({ schemaVersion: 1, ...list }));
  };
  for (const [pack, blocks] of Object.entries(packs)) write(packFolder(harness, pack), { blocks });
  if (own !== null) write(projectBlocksFolder(project), own);
  return { harness, project, read: () => readBlocks(harness, project) };
}

const refused = (own: object | null, message: RegExp, packs: Record<string, object[]> = {}) =>
  throws(
    homes(packs, own).read,
    (error) => error instanceof SetupError && message.test(error.message),
  );

test("a project without a list has the core's blocks", () => {
  deepEqual([...homes({ dotnet: [entry("tests")] }, null).read().values()], coreBlocks);
});

test("the project's block wins over a pack's, and only the packs it names count", () => {
  const { harness, project, read } = homes(
    { dotnet: [entry("tests"), entry("library")], screens: [entry("pictures")] },
    { packs: ["dotnet"], blocks: [entry("tests", { does: "Its own." })] },
  );
  const blocks = read();
  deepEqual([...blocks.keys()], ["develop-review", "tests", "library"]);
  deepEqual(blocks.get("tests"), {
    ...entry("tests", { does: "Its own." }), home: "project", folder: projectBlocksFolder(project),
  });
  deepEqual(blocks.get("library"), {
    ...entry("library"), home: "pack", folder: packFolder(harness, "dotnet"),
  });
});

test("neither a pack nor a project can replace the review", () => {
  refused({ blocks: [entry("develop-review")] }, /which only the harness itself has/);
  refused({ packs: ["dotnet"], blocks: [] }, /which only the harness itself has/, {
    dotnet: [entry("develop-review")],
  });
});

test("a list that is wrong is a setup error", () => {
  refused({ blocks: [entry("tests"), entry("tests")] }, /names 'tests' twice/);
  refused({ blocks: [entry("tests", { files: ["gone.mjs"] })] }, /has no gone\.mjs in/);
  refused({ packs: ["gone"], blocks: [] }, /names the pack 'gone'/);
  refused({ packs: ["a", "b"], blocks: [] }, /two of its packs have a block 'tests'/, {
    a: [entry("tests")], b: [entry("tests")],
  });
  for (const change of [
    { files: ["../check.mjs"] }, { files: [] }, { places: ["review"] }, { places: [] },
    { minutes: 0 }, { command: [] }, { name: "Tests" }, { judges: false },
  ])
    refused({ blocks: [entry("tests", change)] }, /does not match its schema/);
});

test("a block is found by its name for the places it is made for", () => {
  const blocks = homes({}, { blocks: [entry("tests")] }).read();
  equal(blockFor(blocks, "tests", "check-task").name, "tests");
  throws(() => blockFor(blocks, "test", "check-task"), /No block is named 'test'; there are /);
  throws(() => blockFor(blocks, "tests", "finish"), /for check-task, not for finish/);
});

test("every block judges but one that only reads fixture files", () => {
  const judging = (places: readonly string[]) =>
    isJudging(homes({}, { blocks: [entry("one", { places })] }).read().get("one")!);
  deepEqual(blockPlaces.filter((place) => !judging([place])), ["read-fixtures"]);
  equal(judging(["read-fixtures", "finish"]), true);
});

test("the one block for a place is found without its name", () => {
  const read = (...blocks: object[]) => onlyBlockFor(homes({}, { blocks }).read(), "check-task");
  equal(read(entry("one"), entry("two", { places: ["finish"] })).name, "one");
  throws(() => read(), /lists no block for check-task/);
  throws(() => read(entry("one"), entry("two")), /several blocks for check-task: one, two/);
});

test("a file of the project's blocks judges when one of the blocks that use it does", () => {
  const facts = { places: ["read-fixtures"] };
  const { harness, project } = homes(
    { dotnet: [entry("tests")] },
    { packs: ["dotnet"], blocks: [entry("facts", facts), entry("more", facts)] },
  );
  const files = ["workflow/blocks/check.mjs"];
  deepEqual(projectBlockFiles(harness, project), { judging: [], others: files });
  const shared = homes({}, { blocks: [entry("facts", facts), entry("tests")] });
  deepEqual(projectBlockFiles(shared.harness, shared.project), { judging: files, others: [] });
});

test("the loop cannot change how blocks are found and run", () => {
  const files = [
    "workflow/src/blocks/block-lists.ts", "workflow/src/blocks/envelope.ts",
    "workflow/src/blocks/run-block.ts", "workflow/tests/block-lists.test.ts",
    "workflow/tests/block-run.test.ts", "workflow/blocks/blocks.json",
    "workflow/packs/dotnet/blocks.json",
  ];
  const file = {
    change: "modified", before: null, after: null, added: 1, removed: 0, binary: false,
  } as const;
  const patch = {
    files: files.map((path) => ({ path, ...file })), others: [], text: "", added: 7, removed: 0,
  };
  for (const reach of ["repair", "proposal", "ability"] as const)
    deepEqual(outsideScope(patch, reach), files);
});

import { deepEqual, equal, ok, rejects } from "node:assert/strict";
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { ProgramBlock } from "../src/blocks/block-lists.js";
import { runBlock, type BlockWork, type RunBlockOptions } from "../src/blocks/run-block.js";
import { SetupError } from "../src/host/setup-error.js";

const work = mkdtempSync(join(tmpdir(), "block-run-"));
after(() => rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const task: BlockWork = {
  place: "check-task",
  folders: { project: join(work, "project"), work: join(work, "tree") },
  task: { id: "T001", title: "Move the parser" },
  goal: { name: "parser", sentences: ["The parser stands alone."] },
};

const head = [
  'import { readFileSync, writeFileSync } from "node:fs";',
  "const [request, answer] = process.argv.slice(-2);",
  'const asked = JSON.parse(readFileSync(request, "utf8"));',
  "const say = (rest) => writeFileSync(answer, JSON.stringify(",
  '  { schemaVersion: 1, outcome: "passed", findings: [], proof: [], ...rest }));',
].join("\n");

let count = 0;
/** Runs a program with this text as a block, in a folder whose name is not plain ASCII. */
function run(text: string, change: Partial<ProgramBlock> = {}, options: RunBlockOptions = {}) {
  const folder = join(work, `блок ${++count}`);
  mkdirSync(folder);
  writeFileSync(join(folder, "block.mjs"), `${head}\n${text}\n`);
  const block: ProgramBlock = {
    home: "project", folder, name: "check", does: "Checks.", places: ["check-task"],
    command: ["node", "block.mjs"], files: ["block.mjs"], minutes: 1, ...change,
  };
  const runFolder = join(folder, "run");
  return { runFolder, answer: runBlock(block, task, runFolder, options) };
}

const refused = (message: RegExp) => (error: unknown) =>
  error instanceof SetupError && message.test(error.message);

test("a block reads its request and answers with findings, proof and output", async () => {
  const { runFolder, answer } = run(`
    console.log("read", asked.task.id);
    writeFileSync(asked.folders.proof + "/счёт.txt", "3");
    say({ outcome: "failed", proof: ["счёт.txt"], output: asked,
      findings: [{ says: "Нет теста", file: "src/a.ts", line: 3 }, { says: "Too long" }] });`);
  const given = await answer;
  const request = JSON.parse(readFileSync(join(runFolder, "request.json"), "utf8"));
  deepEqual(request, {
    ...task, schemaVersion: 1, block: "check",
    folders: { ...task.folders, proof: join(runFolder, "proof") },
  });
  deepEqual(given.output, request);
  equal(given.outcome, "failed");
  deepEqual(given.findings, [
    { says: "Нет теста", file: "src/a.ts", line: 3 }, { says: "Too long" },
  ]);
  equal(readFileSync(join(runFolder, "output.log"), "utf8"), "read T001\n");
  deepEqual(readdirSync(join(runFolder, "proof")), ["счёт.txt"]);
});

test("a block sees no key", async () => {
  const { answer } = run("say({ output: Object.keys(process.env) });", {}, {
    environment: {
      ...process.env, ANTHROPIC_API_KEY: "a", gh_token: "b", DB_PASSWORD: "c",
      CLAUDE_CODE_USE_BEDROCK: "1", PLAIN: "d",
    },
  });
  const names = (await answer).output as string[];
  ok(names.includes("PLAIN"));
  deepEqual(names.filter((name) => /key|token|password|bedrock/i.test(name)), []);
});

test("a block that breaks has judged nothing, whatever it wrote", async () => {
  const thrown = run('say({}); throw new Error("no disk");');
  await rejects(thrown.answer, refused(/status 1: [^]*no disk/));
  await rejects(run('console.log("hm");').answer, refused(/wrote no answer: hm/));
  await rejects(run('writeFileSync(answer, "{");').answer, refused(/cannot be read/));
  await rejects(run("say({}); process.kill(process.pid);").answer, SetupError);
  for (const wrong of [
    '{ outcome: "failed" }', '{ outcome: "skipped" }', "{ schemaVersion: 2 }", "{ note: 1 }",
    '{ findings: [{ says: "x", line: 1 }] }', '{ findings: [{ says: "x", file: "../a.ts" }] }',
    '{ findings: [{ says: "x", file: "C:/a.ts" }] }', '{ proof: ["/etc/hosts"] }',
  ])
    await rejects(run(`say(${wrong});`).answer, refused(/does not match its schema/), wrong);
  await rejects(run('say({ proof: ["gone.txt"] });').answer, refused(/names the proof gone\.txt/));
});

test("a block that takes too long or is stopped is a setup error", async () => {
  const forever = 'console.log("on it"); setInterval(() => {}, 1000);';
  await rejects(run(forever, { minutes: 0.02 }).answer, refused(/stopped after 0\.02 minutes/));

  const stop = new AbortController();
  const { runFolder, answer } = run(forever, {}, { signal: stop.signal });
  const ended = rejects(answer, refused(/because the run was stopped/));
  while (!existsSync(join(runFolder, "output.log")))
    await new Promise((done) => setTimeout(done, 20));
  stop.abort();
  await ended;
  await rejects(run("say({});", {}, { signal: stop.signal }).answer, refused(/was stopped/));
});

test("a program that is missing, another place and a used folder are setup errors", async () => {
  await rejects(run("", { command: ["no-such-program"] }).answer, refused(/cannot start/));
  await rejects(run("", { command: ["./gone"] }).answer, refused(/cannot start/));
  await rejects(run("say({});", { places: ["finish"] }).answer, refused(/not one for check-task/));
  const folder = join(work, "used");
  mkdirSync(folder);
  const block = { name: "check", places: ["check-task"], folder } as unknown as ProgramBlock;
  await rejects(runBlock(block, task, folder), refused(/holds an earlier run/));
});

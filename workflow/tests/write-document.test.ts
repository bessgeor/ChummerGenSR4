import { deepStrictEqual } from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { writeDocument } from "../src/steps/write-document.js";
import { scratch } from "./diagnosis-fixtures.js";

test("a state file is replaced whole through a temporary file that is not left behind", () => {
  const folder = join(scratch("workflow-write-"), "state");
  const path = join(folder, "ledger.json");
  writeDocument(path, { schemaVersion: 1, exposures: [] });
  writeDocument(path, { schemaVersion: 1, exposures: [{ candidate: "tuned-0" }] });
  deepStrictEqual(JSON.parse(readFileSync(path, "utf8")), { schemaVersion: 1, exposures: [{ candidate: "tuned-0" }] });
  deepStrictEqual(readdirSync(folder), ["ledger.json"]);
});

/** Reads the file about every millisecond, far more often than an open dashboard, and says once that it has started. */
const reading = `
const { readFileSync, statSync } = require("node:fs");
const path = process.argv[1];
const read = () => {
  try { statSync(path); JSON.parse(readFileSync(path, "utf8")); } catch (error) { if (error instanceof SyntaxError) throw error; }
  setTimeout(read, 1);
};
read();
console.log("reading");
`;

test("a document another process reads all the time is still replaced", async () => {
  const path = join(scratch("workflow-write-read-"), "loop.json");
  writeDocument(path, { turn: 0 });
  const reader = spawn(process.execPath, ["-e", reading, path], { stdio: ["ignore", "pipe", "inherit"] });
  const ended = new Promise<void>((resolve) => reader.once("exit", () => resolve()));
  try {
    await new Promise<void>((resolve) => reader.stdout.once("data", () => resolve()));
    for (let turn = 1; turn <= 300; turn++) writeDocument(path, { turn });
    deepStrictEqual(JSON.parse(readFileSync(path, "utf8")), { turn: 300 });
    deepStrictEqual(reader.exitCode, null, "the reader never saw a truncated document");
  } finally {
    reader.kill();
    await ended;
  }
});

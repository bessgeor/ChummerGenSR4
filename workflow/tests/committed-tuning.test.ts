import { deepStrictEqual } from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { evaluatedJobKinds } from "../src/evals/evaluated-job-kinds.js";
import { privateText, textsOf } from "../src/publication/private-text.js";
import { committedTuningPaths, tuningProblems } from "../src/tuning/committed-tuning.js";

// The loop merges its own tunings once CI passes, so this is what CI knows of them.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (path: string) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : null);

test("every tuned prompt in use has the measurement that allows it, and extends the code's prompt", () => {
  deepStrictEqual(tuningProblems(read), []);
});

test("the committed tuning files hold no path of a machine, address, link or key", () => {
  const paths = [committedTuningPaths.ledger, ...evaluatedJobKinds.flatMap((jobKind) => [committedTuningPaths.active(jobKind), committedTuningPaths.certificate(jobKind)])];
  const texts = paths.map(read).flatMap((text) => (text === null ? [] : textsOf(JSON.parse(text))));
  deepStrictEqual(texts.filter((text) => privateText(text) !== null), []);
});

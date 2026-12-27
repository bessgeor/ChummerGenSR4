import { deepEqual, notEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { readCheckout } from "../plan.mjs";

const root = resolve(import.meta.dirname, "..", "..");
const sample = "workflow/tests/sample-project/";

test("the sample project the harness's tests can run for says what the project says", () => {
  const files = [...readCheckout(root).files].filter((file) => file.startsWith(sample));
  notEqual(files.length, 0);
  const text = (file) => readFileSync(join(root, file), "utf8");
  deepEqual(files.filter((file) => text(file) !== text(file.slice(sample.length))), []);
});

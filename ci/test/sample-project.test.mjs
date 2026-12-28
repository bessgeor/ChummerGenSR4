import { deepEqual, notEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readCheckout } from "../plan.mjs";
import { isAlone, project, root } from "./checkouts.mjs";

const sample = "workflow/tests/sample-project/";

test("the sample project the harness's tests can run for says what the project says", { skip: isAlone }, () => {
  const files = [...readCheckout(root).files].filter((file) => file.startsWith(sample));
  notEqual(files.length, 0);
  const text = (folder, file) => readFileSync(join(folder, file), "utf8");
  deepEqual(files.filter((file) => text(root, file) !== text(project, file.slice(sample.length))), []);
});

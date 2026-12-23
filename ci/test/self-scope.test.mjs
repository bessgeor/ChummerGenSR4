import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);

test("every file the loop's repairs may not change exists: one that moved would come within reach", () => {
  const scope = readFileSync(new URL("workflow/src/self/self-scope.ts", root), "utf8");
  const list = /export const outOfReach[^=]*= \[([^\]]*)\]/.exec(scope)[1];
  const files = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.ok(files.length > 10);
  assert.deepEqual(files.filter((file) => !existsSync(new URL(`workflow/src/${file}`, root))), []);
});

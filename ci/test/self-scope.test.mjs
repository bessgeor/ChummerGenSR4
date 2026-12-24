import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);

test("every file the loop may repair exists, and none lies in a folder that judges its work", () => {
  const scope = readFileSync(new URL("workflow/src/self/self-scope.ts", root), "utf8");
  const files = [...scope.matchAll(/\.\.\.inFolder\("([^"]+)", "([^"]+)"\)/g)].flatMap(([, folder, names]) => names.split(" ").map((name) => `${folder}/${name}.ts`));
  assert.ok(files.length > 10);
  assert.deepEqual(files.filter((file) => !existsSync(new URL(`workflow/src/${file}`, root))), []);
  const judging = /^(?:coverage|evals|git|goal|inventory|loop-driver|options|publication|repair|review|self|steps|triage|tuning|widening)\//;
  assert.deepEqual(files.filter((file) => judging.test(file)), []);
});

test("the known differences a proposal is tested against exist, and lie where no proposal can change them", () => {
  for (const path of ["parity/tests/Parity.Hosted.Tests/KnownDifferencesTests.cs", "workflow/tests/known-differences.test.ts"]) assert.ok(existsSync(new URL(path, root)), path);
});

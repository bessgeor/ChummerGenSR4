import { deepEqual, equal, ok } from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { harnessRoot } from "../src/harness-root.js";
import { workflowPaths } from "../src/paths.js";
import { outsideScope } from "../src/self/self-scope.js";

test("the harness's root is the folder its own files lie in", () => {
  ok(existsSync(join(harnessRoot, "workflow", "src", "harness-root.ts")));
  ok(existsSync(join(harnessRoot, "parity", "src", "Parity.Capture", "Parity.Capture.csproj")));
});

test("another project's paths keep the harness's own root", () => {
  const project = join("C:", "project");
  const paths = workflowPaths(project);
  equal(paths.repositoryRoot, project);
  equal(paths.harnessRoot, harnessRoot);
  equal(paths.workflowFolder, join(project, "out", "workflow"));
  equal(workflowPaths(project, join("C:", "harness")).harnessRoot, join("C:", "harness"));
});

test("the loop cannot change where the harness's root is", () => {
  const files = ["workflow/src/harness-root.ts", "workflow/tests/harness-root.test.ts"];
  const file = { change: "modified", before: null, after: null, added: 1, removed: 0, binary: false } as const;
  const patch = { files: files.map((path) => ({ path, ...file })), others: [], text: "", added: 2, removed: 0 };
  for (const reach of ["repair", "proposal", "ability"] as const) deepEqual(outsideScope(patch, reach), files);
});

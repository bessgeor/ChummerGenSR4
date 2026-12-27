import { deepEqual, equal, ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { harnessRoot } from "../src/harness-root.js";
import { workflowPaths } from "../src/paths.js";
import { hostAttemptBuild } from "../src/repair/attempt-host.js";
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

test("the harness's tools work on another project from the harness's own folder", async () => {
  const [project, harness] = [join("C:", "project"), join("C:", "harness")];
  const paths = workflowPaths(project, harness);
  for (const folder of [paths.captureTools, paths.compareTools]) ok(folder.startsWith(join(harness, "parity", "src")));
  equal(paths.canonicalApp, join(project, "bin"));
  const commands: (readonly string[])[] = [];
  const run = async ({ args }: { readonly args: readonly string[] }) => {
    commands.push(args);
    return 0;
  };
  const request = { label: "build", source: "tree", output: "out", log: "log", signal: new AbortController().signal };
  await hostAttemptBuild(paths, { lanes: [], run })(request);
  deepEqual(commands, [[
    join(harness, "parity", "scripts", "build-candidate.mjs"), "--project", project,
    "--source", "tree", "--output", "out", "--log", "log",
  ]]);
});

test("the build script takes the app from the project it is given", () => {
  const project = mkdtempSync(join(tmpdir(), "harness-root-"));
  try {
    const script = join(harnessRoot, "parity", "scripts", "build-candidate.mjs");
    const built = spawnSync(process.execPath, [script, "--project", project], { encoding: "utf8" });
    equal(built.status, 3);
    ok(built.stderr.includes(`There is no project ${join(project, "Chummer", "Chummer.csproj")}.`));
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("the loop cannot change where either root is", () => {
  const files = ["harness-root", "project-root"].flatMap((name) => [`workflow/src/${name}.ts`, `workflow/tests/${name}.test.ts`]);
  const file = { change: "modified", before: null, after: null, added: 1, removed: 0, binary: false } as const;
  const patch = { files: files.map((path) => ({ path, ...file })), others: [], text: "", added: 4, removed: 0 };
  for (const reach of ["repair", "proposal", "ability"] as const) deepEqual(outsideScope(patch, reach), files);
});

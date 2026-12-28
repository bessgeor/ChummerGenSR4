import { deepEqual, equal, notEqual, ok } from "node:assert/strict";
import { test } from "node:test";
import { addLcov, share } from "../coverage.mjs";
import { readOwnership, sidesOf } from "../ownership.mjs";
import { CHECKOUT_READS, inputKey, plan, readCheckout, shards, testFiles } from "../plan.mjs";
import { isAlone, project, root } from "./checkouts.mjs";

const checkout = readCheckout(root, project);
const all = testFiles(checkout.files);
const planOf = (...changed) => plan({ ...checkout, changed });
const jobs = (planned) => everyJob.filter((job) => planned[job]);
const everyJob = ["typecheck", "contracts", "specs", "tools", "app", "records"];

test("a document runs nothing", () => {
  const planned = planOf("README.md", "docs/rider-mcp.md");
  deepEqual([jobs(planned), planned.shards], [[], []]);
});

test("a source file runs the type check and only the tests that reach it", () => {
  const planned = planOf("workflow/src/triage/clusters.ts");
  deepEqual(jobs(planned), ["typecheck"]);
  ok("workflow/tests/triage.test.ts" in planned.why);
  ok(!("workflow/tests/rename-with-retry.test.ts" in planned.why));
  ok(planned.testsPicked < all.length);
});

test("the dashboard's client runs the type check, the test that bundles it and the one that scans its text", () => {
  for (const file of ["App.tsx", "tsconfig.json"]) {
    const planned = planOf(`workflow/src/dashboard/client/${file}`);
    deepEqual([jobs(planned), Object.keys(planned.why)], [["typecheck"], ["workflow/tests/app-names.test.ts", "workflow/tests/dashboard.test.ts"]]);
  }
});

test("a file a test starts as a child process counts", () => {
  ok("workflow/tests/checkpoint-database.test.ts" in planOf("workflow/tests/checkpoint-reader.ts").why);
});

test("AGENTS.md runs the tools' tests, which compare the canonical hash in it", () => {
  deepEqual(jobs(planOf("AGENTS.md")), ["tools"]);
  equal(planOf("workflow/adapter.json").app, true);
});

test("a goal's file or record runs the app's job, which holds the build to the met goals", () => {
  ok(jobs(planOf("workflow/goals/coverage.json")).includes("app"));
  ok(jobs(planOf("workflow/goals/met/coverage.json")).includes("app"));
});

test("app code runs the app's job and the tests that read the app, and none of the harness's jobs", () => {
  const planned = planOf("Core/Character.cs");
  deepEqual([jobs(planned), planned.shards], [["app"], []]);
  deepEqual([jobs(planOf("tests/Chummer.Tests/EquipmentTests.cs")), planOf("tests/Chummer.Tests/EquipmentTests.cs").testsPicked], [["app"], 0]);
  ok("workflow/tests/app-inventory.test.ts" in planned.why);
  ok(!("workflow/tests/loop-graph.test.ts" in planned.why));
});

test("the app's lines are looked for when its code or the harness's changes, and in a full run", () => {
  for (const file of ["Core/Character.cs", "workflow/tests/triage.test.ts", "parity/src/Parity.Cases/ContractJson.cs", "contracts/schemas/parity-cases.schema.json", "ci/app-lines.mjs", "openspec/config.yaml", "AGENTS.md"]) equal(planOf(file).lines, true, file);
  for (const file of ["README.md", "parity/cases/characters.json"]) equal(planOf(file).lines, false, file);
});

test("a schema runs the contract, type and C# checks that depend on it", () => {
  deepEqual(jobs(planOf("contracts/schemas/parity-cases.schema.json")), ["contracts", "tools", "app"]);
  deepEqual(jobs(planOf("contracts/generated/typescript/parity-cases.ts")), ["typecheck", "contracts", "tools", "app"]);
});

test("specs run only their validation, and the fixes also the tests that read them", () => {
  const specs = planOf("openspec/config.yaml");
  deepEqual([jobs(specs), specs.testsPicked], [["specs", "records"], 0]);
  ok("workflow/tests/fix-changes.test.ts" in planOf("fixes/openspec/config.yaml").why);
});

test("what cannot be placed, shared files and a full run run everything", () => {
  for (const planned of [planOf("new-folder/file.txt"), planOf("package.json"), planOf("ci/plan.mjs"), planOf(".github/workflows/ci.yml"), plan({ ...checkout, changed: null })]) {
    deepEqual([jobs(planned), planned.testsPicked], [everyJob, all.length]);
  }
});

test("a workflow file that no test reaches, also a deleted one, runs every test", () => {
  equal(planOf("workflow/src/gone.ts").testsPicked, all.length);
});

test("a file that locates the checkout and is not declared is taken to read everything", () => {
  const files = new Set(["workflow/tests/new.test.ts", "Core/Character.cs"]);
  const read = (file) => (file.endsWith("new.test.ts") ? "const root = join(import.meta.dirname, '..');" : "");
  equal(plan({ files, read, changed: ["Core/Character.cs"] }).testsPicked, 1);
});

test("the harness's tests are those that the sample project is enough for", () => {
  const { shards: harness, projectShards: project } = plan({ ...checkout, changed: null });
  const files = (list) => list.flatMap(({ tests }) => tests);
  deepEqual([...files(harness), ...files(project)].sort(), all);
  for (const name of ["loop-graph", "fix-changes", "adapter"]) ok(files(harness).includes(`workflow/tests/${name}.test.ts`), name);
  for (const name of ["app-inventory", "committed-cases", "committed-tuning"]) ok(files(project).includes(`workflow/tests/${name}.test.ts`), name);
});

test("a case runs the project's checks only", () => {
  const planned = planOf("parity/cases/characters.json");
  deepEqual([jobs(planned), planned.shards], [["app"], []]);
});

test("a side in a repository of its own plans only its jobs, and both look for the app's lines", () => {
  const planOfSide = (side, ...changed) => plan({ ...checkout, side, changed: changed.length === 0 ? null : changed });
  const [harness, app] = [planOfSide("harness"), planOfSide("project")];
  deepEqual([jobs(harness), harness.lines, harness.projectShards], [["typecheck", "contracts", "specs", "tools"], true, []]);
  deepEqual([jobs(app), app.lines, app.shards], [["app", "records"], true, []]);
  deepEqual([...harness.shards, ...app.projectShards].flatMap(({ tests }) => tests).sort(), all);
  deepEqual(planOfSide("project", "workflow/harness-version.json"), { ...app, why: planOfSide("project", "workflow/harness-version.json").why });
  deepEqual([jobs(planOfSide("project", "parity/cases/characters.json")), planOfSide("harness", "ci/gate.mjs").shards.length > 0], [["app"], true]);
});

test("every declared reader and folder exists", () => {
  for (const [file, folders] of Object.entries(CHECKOUT_READS)) {
    ok(checkout.files.has(file), file);
    const isHere = (folder) => !isAlone || !sidesOf(folder, readOwnership(root)).includes("project");
    for (const folder of folders.filter(isHere)) ok([...checkout.files].some((tracked) => tracked.startsWith(folder)), folder);
  }
});

test("every test file is in exactly one shard, and few tests take one machine", () => {
  const spread = shards(all, 4);
  equal(spread.length, 4);
  deepEqual(spread.flatMap((shard) => shard.tests).sort(), all);
  equal(shards(all.slice(0, 1), 4).length, 1);
  deepEqual(shards([], 4), []);
});

test("an input key follows the files a test reaches and no others", () => {
  const key = (file) => inputKey("workflow/tests/triage.test.ts", { ...checkout, blobs: new Map(checkout.blobs).set(file, "changed") });
  const now = inputKey("workflow/tests/triage.test.ts", checkout);
  notEqual(key("workflow/src/triage/clusters.ts"), now);
  notEqual(key("contracts/examples/parity-compare-report.example.json"), now);
  equal(key("README.md"), now);
});

test("coverage adds up the hits of several tests", () => {
  const covered = addLcov("SF:a.ts\nDA:1,0\nDA:2,3\nend_of_record\n", new Map());
  addLcov("SF:a.ts\nDA:1,2\nDA:3,0\nend_of_record\n", covered);
  equal(share(covered.values()), "66.7 % (2 of 3 lines)");
  equal(share([]), "none");
});

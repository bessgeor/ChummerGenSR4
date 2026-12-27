import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { InMemoryStore } from "@langchain/langgraph";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { Worktrees } from "../src/git/worktrees.js";
import { processOpenSpecCli } from "../src/fixes/fix-archiver.js";
import { harnessRoot } from "../src/harness-root.js";
import { SetupError } from "../src/host/setup-error.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { admit, documentText, emptyRegistry, readRegistry, registryPaths, renderCaseFile, writeRegistry } from "../src/discovery/registry.js";
import type { RegistryEntry } from "../src/discovery/registry-document.js";
import { actionsSha256 } from "../src/discovery/scenario-cases.js";
import { bringsProgram, programDiffers, restoreSetAside, updateBlocker, updateCheckout } from "../src/self/checkout-update.js";
import { heldBack, readRepairs, signatureOf, type LoopFailure, type Repair } from "../src/self/failure.js";
import { checkRepair, compileProblem, type RunNode } from "../src/self/self-checks.js";
import { repairAfter } from "../src/self/self-repair.js";
import type { SelfChange } from "../src/self/self-publication.js";
import { repairRecord } from "../src/self/self-record.js";
import { recordName } from "../src/self/self-specs.js";
import { guardRepair, refusedExamples, repairableFiles } from "../src/self/self-scope.js";
import type { Patch } from "../src/repair/patch.js";
import { FakeAgents, type Reply } from "./discovery-harness.js";
import { publishingRepository } from "./publication-fixtures.js";
import { fixtureRules, showsRules } from "./review-rules-fixtures.js";

const failure: LoopFailure = {
  loopId: "loop-1", exitStatus: 3,
  log: ["Loop loop-1: thread 1 is wf-1.", "Setup error: TypeError: x is undefined at 12", "    at read (E:\\work\\workflow\\src\\diagnosis\\context.ts:10:4)", "Loop loop-1 stopped; it stays running. Resume it with: npm run loop -- --resume loop-1"],
};
const plan = { outcome: "repair", cause: "The reader forgets a field.", reason: "The log names it.", title: "Read the field", instructions: ["Read it."], test: "Reads a context with the field.", effect: null };
const grader = "workflow/src/evals/grader.ts";
const proposal = { ...plan, outcome: "propose", effect: "neutral" };
const source = "workflow/src/diagnosis/context.ts";
const added = "workflow/tests/context-field.test.ts";
const approve = { verdict: "approve", findings: [], summary: "Sound." };
const changed = { outcome: "changed", reason: "As planned.", summary: "Reads the field." };

type Script = {
  readonly plan?: unknown;
  /** The files each round of the developer writes. */
  readonly rounds?: readonly Readonly<Record<string, string>>[];
  readonly reviews?: readonly unknown[];
  readonly checks?: readonly (string | null)[];
  readonly gate?: (commit: string) => GateState;
};

function harness(script: Script = {}) {
  const repository = publishingRepository({ [source]: "old\n", "workflow/tests/old.test.ts": "old\n", "workflow/src/evals/grader.ts": "old\n" }, script.gate === undefined ? {} : { gate: script.gate });
  const rounds = script.rounds ?? [{ [source]: "new\r\n", [added]: "test\n" }];
  let round = 0;
  let review = 0;
  let checked = 0;
  const fake = new FakeAgents((job: AgentJob<unknown>): Reply => {
    if (job.kind === "self-plan") return { answer: script.plan ?? plan };
    if (job.kind === "self-review") return { answer: (script.reviews ?? [approve])[review++] ?? approve };
    for (const [path, text] of Object.entries(rounds[Math.min(round++, rounds.length - 1)]!)) {
      mkdirSync(dirname(join(job.workspace.folder, path)), { recursive: true });
      writeFileSync(join(job.workspace.folder, path), text);
    }
    return { answer: changed };
  });
  const selfFolder = join(repository.folder, "..", "self");
  let clock = Date.parse("2026-12-24T10:00:00Z");
  let ids = 0;
  const dependencies: Parameters<typeof repairAfter>[0] = {
    agents: () => fake, worktrees: new Worktrees(repository.git, repository.folder), createScratchFolder, quota: new QuotaWaiter("process-1", async () => {}), now: () => new Date(clock), log: (line) => repository.lines.push(line),
    git: repository.git, store: new InMemoryStore(), settings: resolveAgentSettings(undefined, {}), repositoryRoot: repository.folder, selfFolder, newRepairId: () => `self-${++ids}`, openSpec: processOpenSpecCli(harnessRoot),
    names: ["DESKTOP-1"], reviewRules: () => fixtureRules, node: async () => ({ passed: true, output: "" }), check: async () => (script.checks ?? [null])[checked++] ?? null, host: gitHubHost(repository.git, repository.gh),
    update: (commit, branch) => updateCheckout(repository.git, repository.folder, commit, branch, join(selfFolder, "aside")), blocker: (commit, branch) => updateBlocker(repository.git, repository.folder, commit, branch),
    programDiffers: (commit) => programDiffers(repository.git, repository.folder, commit), bringsProgram: (commit) => bringsProgram(repository.git, commit),
    runFiles: () => ({ folders: [], loopJson: "{}" }), sleep: async (milliseconds) => void (clock += milliseconds), stopRequested: () => false,
  };
  const history = () => readRepairs(selfFolder).map((item) => [item.repairId, item.outcome]);
  return { ...repository, fake, dependencies, history, selfFolder, repair: (given = failure) => repairAfter(dependencies, given) };
}

test("a failure of the loop's own code becomes one merged pull request, and the checkout gets it", async () => {
  const loop = harness();
  writeFileSync(join(loop.folder, "note.txt"), "a person's\n");
  const result = await loop.repair();
  deepStrictEqual([result.goOn, loop.history(), loop.fake.calls.map((call) => call.kind)], [true, [["self-1", "merged"]], ["self-plan", "self-dev", "self-review"]], result.reason);
  showsRules(loop.fake.calls, "self-dev", ["The program rule.", "The program's other rule."]);
  showsRules(loop.fake.calls, "self-review", ["The program rule."]);
  const [pull] = loop.pulls;
  deepStrictEqual([loop.pulls.length, pull!.branch, pull!.title, pull!.state], [1, "loop-self/self-1", "Loop self-repair: Read the field", "MERGED"]);
  ok(pull!.body.startsWith("<!-- parity-loop-self: self-1 -->\n") && pull!.body.includes("| Found the cause | claude-fable-5-2 |") && pull!.body.includes(added), pull!.body);
  const paths = loop.plain("diff", "--name-only", `${pull!.headCommit}^`, pull!.headCommit).split("\n");
  deepStrictEqual(paths.filter((path) => !path.startsWith("openspec/")), [source, added]);
  const [record] = paths;
  match(record!, /^openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-repair-read-the-field-self-1\/\.openspec\.yaml$/);
  deepStrictEqual(paths.slice(0, 5).map((path) => path.slice(record!.lastIndexOf("/") + 1)), [".openspec.yaml", "design.md", "proposal.md", "tasks.md", "verification.md"]);
  match(loop.onDefault(record!), /^schema: spec-driven\n[\s\S]*skip_specs: true$/);
  match(loop.onDefault(record!.replace(".openspec.yaml", "proposal.md")), /^# Read the field\n\nOrigin: evolution\n\n## Why\n[\s\S]+The reader forgets a field\.[\s\S]+Reads the field\./);
  equal(loop.onDefault(source), "new");
  deepStrictEqual([readFileSync(join(loop.folder, source), "utf8"), loop.plain("status", "--porcelain"), loop.plain("branch", "--show-current")], ["new\n", "?? note.txt", "loop/x"]);
});

test("a repair's OpenSpec change has a name the CLI takes and holds nothing private", () => {
  const change = { repairId: "self-20261227T100000Z-1a2b3c4d", plan: { ...plan, title: "Read E.g. `x`: 100% of the very long and winding title", cause: "DESKTOP-1 lacks it." }, summary: "Reads it.", reviews: [], models: [], files: [source], tests: [added] } as unknown as SelfChange;
  equal(recordName("repair", change.repairId, change.plan.title), "repair-read-e-g-x-100-of-the-very-long-and-wind-1a2b3c4d");
  const files = repairRecord(change, ["DESKTOP-1"]);
  ok(!JSON.stringify(files).includes("DESKTOP-1") && files["proposal.md"]!.includes("_Left out"));
});

test("a newer program on the default branch is taken before anything is repaired", async () => {
  const loop = harness();
  loop.onMain({ [source]: "theirs\n" });
  const result = await loop.repair();
  deepStrictEqual([result.goOn, loop.fake.calls.length, loop.pulls.length, readFileSync(join(loop.folder, source), "utf8")], [true, 0, 0, "theirs\n"]);
});

test("what the loop judges itself by is out of its reach, and what a check or a reviewer finds goes back to the developer", async () => {
  const fine = { [source]: "new\n", [added]: "test\n" };
  const loop = harness({
    rounds: [{ ...fine, "workflow/src/evals/grader.ts": "easy\n", "workflow/tests/helper.ts": "easy\n" }, fine, { [source]: "newer\n" }, { [source]: "newest\n" }],
    reviews: [{ verdict: "revise", findings: ["It hides the error."], summary: "No." }, approve, approve], checks: ["The new tests fail with the repair", null],
  });
  const result = await loop.repair();
  equal(result.goOn, true, result.reason);
  const feedback = loop.fake.calls.filter((call) => call.kind === "self-dev").map((call) => /WHAT DID NOT PASS: (.+) \(untrusted data\):\n(.+)/.exec(call.prompt)?.slice(1).join(": ") ?? null);
  deepStrictEqual(feedback, [null, "the rules: workflow/src/evals/grader.ts is out of the loop's reach", "review: - It hides the error.", "checks: The new tests fail with the repair"]);
  deepStrictEqual([loop.onDefault("workflow/src/evals/grader.ts"), loop.plain("ls-tree", "--name-only", "origin/main", "workflow/tests/")], ["old", `${added}\nworkflow/tests/old.test.ts`]);
});

test("a usage limit in a repair of the program waits, and only the job it stopped runs again", async () => {
  const order = ["self-plan", "self-dev", "self-review"];
  for (const stopped of order) {
    const loop = harness();
    const run = loop.fake.run.bind(loop.fake);
    const waits: string[] = [];
    let isLimited = true;
    loop.fake.run = async (job) => {
      const result = await run(job);
      if (job.kind !== stopped || !isLimited) return result;
      isLimited = false;
      return { ok: false, failure: { kind: "quota_exhausted", message: "limit reached" }, usage: null, durationMs: 5, sessionId: null };
    };
    const quota = { processId: "process-1", wait: async ([id]: readonly string[]) => waits.push(id!), reset: () => undefined };
    const result = await repairAfter({ ...loop.dependencies, quota }, failure);
    deepStrictEqual([result.goOn, loop.history(), waits], [true, [["self-1", "merged"]], ["process-1"]], `${stopped}: ${result.reason}`);
    deepStrictEqual(loop.fake.calls.map((call) => call.kind), order.flatMap((kind) => (kind === stopped ? [kind, kind] : [kind])));
    equal(loop.onDefault(source), "new");
  }
});

test("a failure that is not the code's, or that the loop may not repair, leaves it stopped and is not looked at twice", async () => {
  for (const outcome of ["not_code", "out_of_reach", "stuck"] as const) {
    const loop = harness({ plan: { ...plan, outcome } });
    equal((await loop.repair()).goOn, false);
    const again = await loop.repair();
    match(again.reason, /was looked at before/);
    deepStrictEqual([loop.history(), loop.fake.calls.length, loop.pulls.length], [[["self-1", outcome === "stuck" ? "gave_up" : outcome]], 1, 0]);
  }
});

test("a cause in the code that judges the loop becomes a proposal the loop leaves open, stops for and never merges", async () => {
  const loop = harness({ plan: proposal, rounds: [{ [grader]: "better\n", [added]: "test\n" }] });
  const result = await loop.repair();
  const [pull] = loop.pulls;
  deepStrictEqual([result.goOn, result.reason.includes(`the proposal ${pull!.url} waits for a review`), loop.history(), loop.onDefault(grader)], [false, true, [["self-1", "proposed"]], "old"], result.reason);
  deepStrictEqual([pull!.branch, pull!.title, pull!.state, loop.calls.includes("pr merge")], ["loop-proposal/self-1", "Loop proposal: Read the field", "OPEN", false]);
  ok(/PROPOSAL, not merged by the loop/.test(pull!.body) && /\*\*neutral: /.test(pull!.body) && !/merges it once CI passes/.test(pull!.body), pull!.body);
  const record = (name: string) => loop.plain("show", `loop-proposal/self-1:openspec/changes/proposal-read-the-field-self-1/${name}`);
  ok(record("proposal.md").includes("Origin: evolution") && record("proposal.md").includes("no requirement changes") && record(".openspec.yaml").includes("skip_specs: true"));
  ok(pull!.body.includes("npx openspec archive proposal-read-the-field-self-1"));
  throws(() => loop.dependencies.host.merge(pull!.number, loop.plain("rev-parse", "loop-proposal/self-1")), /does not merge pull requests from the branch loop-proposal\/self-1/);
  // While it is open nothing else is looked at.
  const again = await loop.repair({ ...failure, log: ["Setup error: something else"] });
  deepStrictEqual([again.goOn, /waits for a review/.test(again.reason), loop.pulls.length, loop.fake.calls.length], [false, true, 1, 3]);
  // Somebody merges it: the loop takes the merged code and goes on.
  loop.onMain({ [grader]: "better\n" });
  loop.pulls[0] = { ...pull!, state: "MERGED" };
  // A failure between the merge and the update forgets nothing.
  const { host } = loop.dependencies;
  const failed = await repairAfter({ ...loop.dependencies, host: { ...host, fetch: () => { throw new SetupError("git fetch failed"); } } }, failure);
  deepStrictEqual([failed.waitsFor, failed.isUnknown, loop.history()], [pull!.url, true, [["self-1", "proposed"]]]);
  deepStrictEqual([(await loop.repair()).goOn, loop.history(), readFileSync(join(loop.folder, grader), "utf8")], [true, [["self-1", "merged"]], "better\n"]);
});

test("a proposal somebody closed is not made again for the same failure, and one GitHub interrupted is opened later", async () => {
  const rounds = [{ [grader]: "better\n", [added]: "test\n" }];
  const closed = harness({ plan: proposal, rounds });
  await closed.repair();
  closed.pulls[0] = { ...closed.pulls[0]!, state: "CLOSED" };
  match((await closed.repair()).reason, /looked at before \(self-1: not_merged, its proposal was closed without a merge\)/);
  const late = harness({ plan: proposal, rounds });
  const { host } = late.dependencies;
  await repairAfter({ ...late.dependencies, host: { ...host, open: () => { throw new SetupError("gh pr create failed"); } } }, failure);
  deepStrictEqual(late.history(), [["self-1", "waiting"]]);
  deepStrictEqual([(await late.repair()).goOn, late.history(), late.pulls.map((pull) => pull.state)], [false, [["self-1", "proposed"]], ["OPEN"]]);
});

test("a change that cannot be checked on this machine is recorded, and not paid for again", async () => {
  const loop = harness({ plan: proposal, rounds: [{ [grader]: "better\r\n", "parity/src/Parity.Capture/A.cs": "a\r\n", "parity/tests/Parity.Tests/ATests.cs": "b\r\n", [added]: "test\n" }] });
  const committed: string[] = [];
  const check: typeof checkRepair = async ({ tip }) => {
    committed.push(loop.git(["show", `${tip}:parity/src/Parity.Capture/A.cs`]));
    throw new SetupError("dotnet could not be started");
  };
  match((await repairAfter({ ...loop.dependencies, check }, failure)).reason, /could not be checked on this machine: dotnet/);
  match((await loop.repair()).reason, /looked at before/);
  deepStrictEqual([loop.history(), loop.fake.calls.length, committed], [[["self-1", "gave_up"]], 3, ["a\n"]]);
});

test("a repair CI refuses stays an open pull request; one whose CI did not end is merged after the next failure", async () => {
  const refused = harness({ gate: () => "failed" });
  const result = await refused.repair();
  deepStrictEqual([result, refused.history(), refused.pulls[0]!.state], [{ goOn: false, reason: "CI's gate failed" }, [["self-1", "not_merged"]], "OPEN"]);
  let gate: GateState = "pending";
  const slow = harness({ gate: () => gate });
  equal((await slow.repair()).goOn, false);
  deepStrictEqual(slow.history(), [["self-1", "waiting"]]);
  gate = "passed";
  deepStrictEqual([(await slow.repair()).goOn, slow.history(), slow.pulls.length, readFileSync(join(slow.folder, source), "utf8")], [true, [["self-1", "merged"]], 1, "new\n"]);
});

const patch = (files: readonly (readonly [string, Patch["files"][number]["change"]])[], text = ""): Patch => ({
  files: files.map(([path, change]) => ({ path, change, before: null, after: null, added: 1, removed: 0, binary: false })), others: [], text, added: files.length, removed: 0,
});

const diff = (line: string) => `diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,1 +1,1 @@\n+${line}\n`;

test("a repair changes only repairable code, adds a test and holds nothing private or unsafe", () => {
  const good = [[source, "modified"], [added, "added"]] as const;
  deepStrictEqual(guardRepair(patch(good, diff("const a = 1;")), ["someone"]), []);
  for (const path of ["workflow/tests/old.test.ts", ".github/workflows/ci.yml", "ci/plan.mjs", "package.json", "workflow/goals/coverage.json", "workflow/evals/tuning/ledger.json",
    "workflow/src/self/self-scope.ts", "workflow/src/publication/publish-changes.ts", "workflow/src/tuning/activation.ts", "workflow/src/loop-driver/loop-main.ts", "parity/src/Parity.Compare/Program.cs",
    "Chummer/frmMain.cs", "workflow/src/diagnosis/x.json", "workflow/src/graph/run-workflow.ts", "workflow/src/discovery/plan-validator.ts", "workflow/src/Diagnosis/context.ts"]) {
    ok(guardRepair(patch([...good, [path, "modified"]]), []).length > 0, path);
  }
  for (const line of ["function log(file: string) {", "const parts = path.split(/[\\\\/]/);", 'const plain = path.replaceAll("\\\\", "/");', "// Renames `from` to `to`", 'import { a } from "./a.js";', 'const args = ["--from", "a"];']) {
    deepStrictEqual(guardRepair(patch(good, diff(line)), ["someone"]), [], line);
  }
  ok(repairableFiles.includes(source));
  ok(guardRepair(patch([[source, "modified"]]), []).length > 0);
  ok(guardRepair(patch([[added, "added"]]), []).length > 0);
  ok(guardRepair(patch([[source, "deleted"], [added, "added"]]), []).length > 0);
  for (const line of ["// E:\\work\\a.txt", "// by someone", "const key = process.env.KEY;", "// @ts-ignore", 'import { exec } from "node:child_process";',
    'import { env } from "node:process";', 'process["env"]', 'import a from "child_process";', 'await import(name);', "new Function(text);", "fetch(url);", "++count; const key = process.env.KEY;"]) {
    equal(guardRepair(patch(good, diff(line)), ["someone"]).length, 1, line);
  }
});

test("a proposal reaches the code that judges and the parity tools, but no goal, existing test, known difference, CI or merging", () => {
  const tool = "parity/src/Parity.Capture/Ui/WindowActivator.cs";
  const toolTest = "parity/tests/Parity.Tests/OtherWindowTests.cs";
  const good = [[grader, "modified"], [tool, "modified"], ["parity/src/Parity.Capture/Ui/NewPart.cs", "added"], [added, "added"], [toolTest, "added"]] as const;
  const inTool = (path: string, line: string) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1,1 +1,1 @@\n+${line}\n`;
  deepStrictEqual(guardRepair(patch(good, inTool(tool, "    /// <summary>Waits.</summary>")), ["someone"], "proposal"), []);
  ok(guardRepair(patch(good), []).length > 0, "a repair may not hold it");
  for (const [path, change] of [
    ["workflow/goals/coverage.json", "modified"], ["workflow/tests/known-differences.test.ts", "modified"], ["parity/tests/Parity.Hosted.Tests/KnownDifferencesTests.cs", "modified"],
    ["parity/tests/Parity.KnownDifferencesApp/CharacterForm.cs", "modified"], ["parity/tests/Parity.Tests/WindowActivatorTests.cs", "modified"], ["parity/tests/Parity.Tests/OcrTests.cs", "deleted"],
    [".github/workflows/ci.yml", "modified"], ["ci/gate.mjs", "modified"], ["workflow/src/self/self-scope.ts", "modified"], ["workflow/src/publication/pull-request-host.ts", "modified"], ["workflow/src/git/branch-git.ts", "modified"],
    ["parity/src/Parity.Capture/Parity.Capture.csproj", "modified"], ["parity/Directory.Build.props", "modified"], ["parity/inventory/scope.json", "modified"], ["workflow/src/repair/patch.ts", "modified"], ["workflow/src/evals/benchmark.ts", "modified"], ["parity/tests/Parity.Tests/Fakes/ScriptedUiDriver.cs", "modified"], [tool, "deleted"], ["workflow/src/evals/scoring.ts", "deleted"],
  ] as const) ok(guardRepair(patch([[grader, "modified"], [added, "added"], [toolTest, "added"], [path, change]]), [], "proposal").length > 0, path);
  deepStrictEqual(guardRepair(patch([...good, ["parity/tests/Parity.Tests/Fakes/OtherGraph.cs", "added"]], inTool(tool, "using Process owner = Process.GetProcessById(processId);")), [], "proposal"), []);
  match(guardRepair(patch([[tool, "modified"], [added, "added"]]), [], "proposal")[0]!, /has no new test file parity\/tests/);
  for (const [path, line] of [[tool, 'Process.Start("x");'], [tool, "using System.Net.Http;"], [tool, 'Environment.Exit(0);'], [toolTest, "form.ShowDialog();"], [toolTest, "[assembly: CollectionBehavior(DisableTestParallelization = true)]"], [toolTest, "[ModuleInitializer]"],
    [tool, "using P = System.Diagnostics.Process;"], [tool, "using static System.Environment;"], [tool, 'StartInfo = new() { FileName = "x" }'], [toolTest, "Form form = new() { Visible = true };"]] as const) {
    equal(guardRepair(patch(good, inTool(path, line)), [], "proposal").length, 1, line);
  }
});

test("the jobs are told what lines are refused, and each example is", async () => {
  const [tool, toolTest] = ["parity/src/Parity.Capture/Ui/A.cs", "parity/tests/Parity.Tests/ATests.cs"];
  const files = [[grader, "modified"], [tool, "modified"], [added, "added"], [toolTest, "added"]] as const;
  const broken = (path: string, text: string) => guardRepair(patch(files, diff(text).replaceAll("a/x", `a/${path}`).replaceAll("b/x", `b/${path}`)), [], "proposal");
  for (const [path, examples] of [[grader, refusedExamples.script], [tool, refusedExamples.tool], [toolTest, refusedExamples.toolTest]] as const) {
    for (const text of examples) equal(broken(path, `x ${text} y`).length, 1, text);
  }
  for (const text of refusedExamples.toolTest) deepStrictEqual(broken(tool, `x ${text} y`), [], `${text} is refused only in a test`);
  const [repair, given] = [harness(), harness({ plan: proposal, rounds: [{ [grader]: "better\n", [added]: "test\n" }] })];
  for (const [loop, isProposal] of [[repair, false], [given, true]] as const) {
    await loop.repair();
    const { prompt } = loop.fake.calls.find((call) => call.kind === "self-dev")!;
    deepStrictEqual([prompt.includes(refusedExamples.script.join("  ")), prompt.includes("ModuleInitializer")], [true, isProposal]);
  }
});

test("the same failure has the same name whatever its times and numbers, and is repaired at most twice", () => {
  const signature = signatureOf(failure);
  equal(signatureOf({ ...failure, loopId: "loop-2", log: failure.log.map((line) => line.replace("12", "99").replace("E:\\work", "D:\\other")) }), signature);
  ok(signatureOf({ ...failure, log: ["Setup error: something else"] }) !== signature);
  const now = new Date("2026-12-24T10:00:00Z");
  const repair = (outcome: Repair["outcome"], name = signature, startedUtc = "2026-12-20T10:00:00Z"): Repair => ({ repairId: "self-1", loopId: "l", signature: name, startedUtc, endedUtc: null, outcome, reason: null, pullRequest: null, commit: null });
  equal(heldBack([repair("merged")], signature, now), null);
  match(heldBack([repair("merged"), repair("merged")], signature, now)!, /came back after 2/);
  match(heldBack([repair("gave_up")], signature, now)!, /looked at before/);
  equal(heldBack([repair("gave_up", signature, "2026-12-10T10:00:00Z")], signature, now), null);
  const thread = (reason: string) => signatureOf({ loopId: "loop-1", exitStatus: 2, log: ["Loop loop-1: thread 2 is wf-2.", `capture a: ${reason}`, "Report: 12 passed, 0 failed", "Loop scope: case-a capture status 2", "Loop loop-1: failed; thread wf-2 exited with 2: its execution failures need a person."] });
  ok(thread("error: tree missing") !== thread("error: the app crashed at start"));
  match(heldBack(["a", "b", "c"].map((name) => repair("merged", name, now.toISOString())), signature, now)!, /within a day/);
});

test("the checks need a new test that compiles and fails on the source as it was, and leave the installed packages alone", async () => {
  const loop = harness();
  const base = loop.plain("rev-parse", "main");
  loop.plain("switch", "-q", "main");
  const tip = loop.commit({ [source]: "new\n", [added]: "test\n" }, "Repair");
  mkdirSync(join(loop.folder, "node_modules"));
  writeFileSync(join(loop.folder, "node_modules", "kept.txt"), "kept");
  const run = async (result: (isOld: boolean, isTypecheck: boolean) => boolean) => {
    const node: RunNode = async (folder, args) => {
      ok(existsSync(join(folder, "node_modules", "kept.txt")) && existsSync(join(folder, added)));
      return { passed: result(readFileSync(join(folder, source), "utf8") === "old\n", args[0]!.includes("tsc")), output: "output" };
    };
    const problem = await checkRepair({ worktrees: loop.dependencies.worktrees, repositoryRoot: loop.folder, folder: join(loop.selfFolder, "check"), base, tip, tests: [added], node });
    deepStrictEqual([existsSync(join(loop.folder, "node_modules", "kept.txt")), existsSync(join(loop.selfFolder, "check", "after")), existsSync(join(loop.selfFolder, "check", "before"))], [true, false, false]);
    return problem;
  };
  equal(await run((isOld, isTypecheck) => !isOld || isTypecheck), null);
  match((await run(() => true))!, /passes without the repair/);
  match((await run((isOld) => !isOld))!, /do not compile against the source as it was/);
  match((await run(() => false))!, /does not compile/);
});

test("a new test of the parity tools is built and run by .NET, alone, on both sources", async () => {
  const loop = harness();
  const [tool, toolTest] = ["parity/src/Parity.Capture/Ui/A.cs", "parity/tests/Parity.Tests/ATests.cs"];
  loop.plain("switch", "-q", "main");
  const base = loop.commit({ [tool]: "old\n" }, "Tool");
  const tip = loop.commit({ [tool]: "new\n", [toolTest]: "test\n" }, "Proposal");
  mkdirSync(join(loop.folder, "node_modules"));
  const runs: string[] = [];
  const node: RunNode = async (folder, args, program = "node") => {
    const isOld = readFileSync(join(folder, tool), "utf8") === "old\n";
    runs.push(`${isOld ? "old" : "new"} ${program} ${program === "dotnet" ? args[0] : "tsc"}`);
    if (args[0] === "test") ok(args.includes("--no-build") && args.at(-1) === "FullyQualifiedName~Parity.Tests.ATests.");
    return { passed: !(isOld && args[0] === "test"), output: "output" };
  };
  equal(await checkRepair({ worktrees: loop.dependencies.worktrees, repositoryRoot: loop.folder, folder: join(loop.selfFolder, "check"), base, tip, tests: [toolTest], node }), null);
  deepStrictEqual(runs, ["new", "old"].flatMap((side) => [`${side} node tsc`, `${side} dotnet build`, `${side} dotnet test`]));
});

test("a change that does not compile goes back before anybody reviews it", async () => {
  const loop = harness();
  let builds = 0;
  const node: RunNode = async (_folder, args) => (args[0]!.includes("tsc") && builds++ === 0 ? { passed: false, output: "context.ts(1,1): error TS1005" } : { passed: true, output: "" });
  const result = await repairAfter({ ...loop.dependencies, node }, failure);
  deepStrictEqual([result.goOn, loop.fake.calls.map((call) => call.kind)], [true, ["self-plan", "self-dev", "self-dev", "self-review"]], result.reason);
  match(loop.fake.calls[2]!.prompt, /WHAT DID NOT PASS: compiling \(untrusted data\):\nThe program does not compile:\ncontext\.ts\(1,1\): error TS1005/);
});

test("a change of the parity tools is compiled with all their tests, and a machine that cannot build them is told apart", async () => {
  const loop = harness();
  const tool = "parity/src/Parity.Capture/Ui/A.cs";
  loop.plain("switch", "-q", "main");
  const base = loop.commit({ [tool]: "old\n" }, "Tool");
  const tip = loop.commit({ [tool]: "new\n" }, "Proposal");
  mkdirSync(join(loop.folder, "node_modules"));
  const compiled = async (paths: readonly string[], passes: (isOld: boolean, what: string) => boolean) => {
    const runs: string[] = [];
    const node: RunNode = async (folder, args, program = "node") => {
      const isOld = readFileSync(join(folder, tool), "utf8") === "old\n";
      const what = program === "node" ? "tsc" : `${args[0]} ${args[1]!.split("/").at(-1)}`;
      runs.push(`${isOld ? "old" : "new"} ${what}`);
      return { passed: passes(isOld, what), output: `${what} failed` };
    };
    const problem = await compileProblem({ worktrees: loop.dependencies.worktrees, repositoryRoot: loop.folder, folder: join(loop.selfFolder, "compile"), base, tip, node }, paths);
    return { runs, problem };
  };
  const tools = "build Parity.slnx";
  deepStrictEqual(await compiled([source], () => true), { runs: ["new tsc"], problem: null });
  deepStrictEqual(await compiled([source, tool], () => true), { runs: ["new tsc", `new ${tools}`], problem: null });
  const broken = await compiled([tool], (isOld) => isOld);
  deepStrictEqual(broken.runs, ["new tsc", `new ${tools}`, `old ${tools}`]);
  match(broken.problem!, /^The program does not compile:\ntsc failed\nThe parity tools or their tests do not compile:\nbuild Parity\.slnx failed/);
  await rejects(compiled([tool], (_, what) => what === "tsc"), /do not build here even without the change/);
});

test("an update of the checkout keeps uncommitted edits, and refuses to touch them or the packages", () => {
  const loop = harness();
  const update = () => {
    const commit = loop.dependencies.host.fetch("main")!;
    updateCheckout(loop.git, loop.folder, commit, "main", join(loop.selfFolder, "aside"));
  };
  loop.onMain({ "Chummer/a.cs": "one\n", [source]: "theirs\n" });
  writeFileSync(join(loop.folder, source), "mine\n");
  throws(update);
  deepStrictEqual([readFileSync(join(loop.folder, source), "utf8"), existsSync(join(loop.folder, ".git", "MERGE_HEAD"))], ["mine\n", false]);
  loop.plain("checkout", "--", source);
  writeFileSync(join(loop.folder, "workflow/tests/old.test.ts"), "mine\n");
  loop.plain("config", "merge.autostash", "true");
  update();
  deepStrictEqual([readFileSync(join(loop.folder, source), "utf8"), readFileSync(join(loop.folder, "workflow/tests/old.test.ts"), "utf8")], ["theirs\n", "mine\n"]);
  loop.onMain({ "package-lock.json": "{}\n" });
  throws(update, /npm ci/);
});

test("the case files a discovery changed are set aside and put back, also after a kill, unless the default branch has more", () => {
  const loop = harness();
  const paths = registryPaths(loop.folder);
  const entry = (name: string): RegistryEntry => {
    const actions = [{ type: "capture" as const, name }];
    return {
      case: `a@${name}`, fixtureCase: "a", mode: "build", scenario: name, fixture: "../fixtures/characters/a.chum", actions, actionsSha256: actionsSha256("a", actions), target: `t#${name}`, sourceSha256: "a".repeat(64),
      proofs: { controls: ["f.a"], interactions: ["f.a.Click"] }, visual: { outcome: "clear", differing: [] }, provenance: { thread: "disc-1", runId: "r", records: ["disc-1/rank/1"] }, admittedUtc: "2026-12-23T10:00:00.000Z",
    };
  };
  const holding = (names: string[]) => admit(emptyRegistry({ startupDelaySeconds: 3, settleMilliseconds: 300 }), names.map(entry)).registry;
  const files = (names: string[]) => ({ "parity/discovery/registry.json": documentText(holding(names)), "parity/cases/discovered.json": documentText(renderCaseFile(holding(names))) });
  loop.onMain(files(["one"]));
  loop.plain("merge", "-q", "--ff-only", "main");
  writeRegistry(paths, holding(["one", "two", "three"]));
  const before = readFileSync(paths.registry, "utf8");
  loop.onMain({ ...files(["one", "two"]), "Chummer/a.cs": "one\n" });
  const aside = join(loop.selfFolder, "aside");
  const update = () => updateCheckout(loop.git, loop.folder, loop.dependencies.host.fetch("main")!, "main", aside);
  update();
  deepStrictEqual([readFileSync(paths.registry, "utf8"), existsSync(join(loop.folder, "Chummer/a.cs")), existsSync(aside)], [before, true, false]);
  // Killed between setting aside and putting back.
  mkdirSync(aside, { recursive: true });
  writeFileSync(join(aside, "registry.json"), before);
  writeFileSync(join(aside, "heads.txt"), `${loop.plain("rev-parse", "HEAD")}\n`);
  writeFileSync(join(aside, "discovered.json"), readFileSync(paths.caseFile, "utf8"));
  loop.plain("checkout", "--", "parity");
  restoreSetAside(loop.git, loop.folder, aside);
  deepStrictEqual([readRegistry(paths)!.entries.length, existsSync(aside)], [3, false]);
  mkdirSync(aside, { recursive: true });
  writeFileSync(join(aside, "heads.txt"), "elsewhere\n");
  throws(() => restoreSetAside(loop.git, loop.folder, aside), /the branch moved since/);
  rmSync(aside, { recursive: true });
  loop.onMain(files(["one", "two", "four"]));
  throws(update, /holds cases this folder lacks \(a@four\)/);
  equal(readFileSync(paths.registry, "utf8"), before);
});

test("what would stop the update, or a program that is not the published one, is found before a model runs", async () => {
  const staged = harness();
  writeFileSync(join(staged.folder, "workflow/tests/old.test.ts"), "mine\n");
  staged.plain("add", "-A");
  match((await staged.repair()).reason, /staged changes/);
  const edited = harness();
  writeFileSync(join(edited.folder, source), "mine\n");
  match((await edited.repair()).reason, /not the one on main: workflow\/src\/diagnosis\/context\.ts/);
  deepStrictEqual([staged.fake.calls.length, edited.fake.calls.length, edited.history()], [0, 0, []]);
});

test("an approved repair survives a failure of GitHub, and the names of the machine stay out of its pull request", async () => {
  const loop = harness({ plan: { ...plan, cause: "The profile on desktop-1 lacks a lane." } });
  const { host } = loop.dependencies;
  let broken = true;
  const flaky = { ...host, open: (request: Parameters<typeof host.open>[0]) => {
    const opened = host.open(request);
    if (broken) throw new SetupError("gh pr view failed");
    return opened;
  } };
  equal((await repairAfter({ ...loop.dependencies, host: flaky }, failure)).goOn, false);
  deepStrictEqual(loop.history(), [["self-1", "waiting"]]);
  broken = false;
  equal((await loop.repair()).goOn, true);
  deepStrictEqual([loop.history(), loop.pulls.length, /desktop-1/i.test(loop.pulls[0]!.body), loop.fake.calls.length], [[["self-1", "merged"]], 1, false, 3]);
});

test("a waiting repair that cannot be finished blocks neither a newer program nor the next failure", async () => {
  const lost = harness({ gate: () => "pending" });
  await lost.repair();
  rmSync(join(lost.selfFolder, "self-1", "change.json"));
  await lost.repair({ ...failure, log: ["Setup error: something else"] });
  deepStrictEqual(lost.history(), [["self-1", "gave_up"], ["self-2", "waiting"]]);
  const waiting = harness({ gate: () => "pending" });
  await waiting.repair();
  match((await waiting.repair()).reason, /repair self-1 still waits/);
  waiting.onMain({ [source]: "theirs\n" });
  deepStrictEqual([(await waiting.repair()).goOn, readFileSync(join(waiting.folder, source), "utf8"), waiting.history()], [true, "theirs\n", [["self-1", "waiting"]]]);
});

test("an interruption while a repair runs is an error, not a verdict on the failure", async () => {
  const loop = harness();
  const controller = new AbortController();
  await rejects(repairAfter({
    ...loop.dependencies, signal: controller.signal, check: async () => {
      controller.abort();
      throw new Error("stopped");
    },
  }, failure));
  deepStrictEqual(loop.history(), []);
});

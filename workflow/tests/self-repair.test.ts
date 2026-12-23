import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { InMemoryStore } from "@langchain/langgraph";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { Worktrees } from "../src/git/worktrees.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { bringsProgram, updateCheckout } from "../src/self/checkout-update.js";
import { heldBack, readRepairs, signatureOf, type LoopFailure, type Repair } from "../src/self/failure.js";
import { checkRepair, type RunNode } from "../src/self/self-checks.js";
import { repairAfter } from "../src/self/self-repair.js";
import { guardRepair, outOfReach } from "../src/self/self-scope.js";
import type { Patch } from "../src/repair/patch.js";
import { FakeAgents, type Reply } from "./discovery-harness.js";
import { publishingRepository } from "./publication-fixtures.js";

const failure: LoopFailure = {
  loopId: "loop-1", exitStatus: 3,
  log: ["Loop loop-1: thread 1 is wf-1.", "Setup error: TypeError: x is undefined at 12", "    at read (E:\\work\\workflow\\src\\diagnosis\\context.ts:10:4)", "Loop loop-1 stopped; it stays running. Resume it with: npm run loop -- --resume loop-1"],
};
const plan = { outcome: "repair", cause: "The reader forgets a field.", reason: "The log names it.", title: "Read the field", instructions: ["Read it."], test: "Reads a context with the field." };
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
    agents: () => fake, worktrees: new Worktrees(repository.git, repository.folder), createScratchFolder, now: () => new Date(clock), log: (line) => repository.lines.push(line),
    git: repository.git, store: new InMemoryStore(), settings: resolveAgentSettings(undefined, {}), repositoryRoot: repository.folder, selfFolder, newRepairId: () => `self-${++ids}`,
    names: ["DESKTOP-1"], node: async () => ({ passed: true, output: "" }), check: async () => (script.checks ?? [null])[checked++] ?? null, host: gitHubHost(repository.git, repository.gh),
    update: (commit, branch, backup) => updateCheckout(repository.git, repository.folder, commit, branch, backup), bringsProgram: (commit) => bringsProgram(repository.git, commit),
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
  const [pull] = loop.pulls;
  deepStrictEqual([loop.pulls.length, pull!.branch, pull!.title, pull!.state], [1, "loop-self/self-1", "Loop self-repair: Read the field", "MERGED"]);
  ok(pull!.body.startsWith("<!-- parity-loop-self: self-1 -->\n") && pull!.body.includes("| Found the cause | claude-fable-5-2 |") && pull!.body.includes(added), pull!.body);
  equal(loop.plain("diff", "--name-only", `${pull!.headCommit}^`, pull!.headCommit), `${source}\n${added}`);
  equal(loop.onDefault(source), "new");
  deepStrictEqual([readFileSync(join(loop.folder, source), "utf8"), loop.plain("status", "--porcelain"), loop.plain("branch", "--show-current")], ["new\n", "?? note.txt", "loop/x"]);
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
    rounds: [{ ...fine, "workflow/src/evals/grader.ts": "easy\n" }, { ...fine, "workflow/src/evals/grader.ts": "old\n" }, { [source]: "newer\n" }, { [source]: "newest\n" }],
    reviews: [{ verdict: "revise", findings: ["It hides the error."], summary: "No." }, approve, approve], checks: ["The new tests fail with the repair", null],
  });
  const result = await loop.repair();
  equal(result.goOn, true, result.reason);
  const feedback = loop.fake.calls.filter((call) => call.kind === "self-dev").map((call) => /WHAT DID NOT PASS: (.+) \(untrusted data\):\n(.+)/.exec(call.prompt)?.slice(1).join(": ") ?? null);
  deepStrictEqual(feedback, [null, "the rules: workflow/src/evals/grader.ts is out of the loop's reach", "review: - It hides the error.", "checks: The new tests fail with the repair"]);
  equal(loop.onDefault("workflow/src/evals/grader.ts"), "old");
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

test("a repair changes only repairable code, adds a test and holds nothing private or unsafe", () => {
  const good = [[source, "modified"], [added, "added"]] as const;
  deepStrictEqual(guardRepair(patch(good, "+++ b/x\n+const a = 1;\n"), ["someone"]), []);
  for (const path of ["workflow/tests/old.test.ts", ".github/workflows/ci.yml", "ci/plan.mjs", "package.json", "workflow/goals/coverage.json", "workflow/evals/tuning/ledger.json",
    "workflow/src/self/self-scope.ts", "workflow/src/publication/publish-changes.ts", "workflow/src/tuning/activation.ts", "workflow/src/loop-driver/loop-main.ts", "parity/src/Parity.Compare/Program.cs",
    "Chummer/frmMain.cs", "workflow/src/diagnosis/x.json", ...outOfReach]) {
    ok(guardRepair(patch([...good, [path, "modified"]]), []).length > 0, path);
  }
  ok(guardRepair(patch([[source, "modified"]]), []).length > 0);
  ok(guardRepair(patch([[added, "added"]]), []).length > 0);
  ok(guardRepair(patch([[source, "deleted"], [added, "added"]]), []).length > 0);
  for (const line of ["// E:\\work\\a.txt", "// by someone", "const key = process.env.KEY;", "// @ts-ignore", 'import { exec } from "node:child_process";']) {
    equal(guardRepair(patch(good, `+${line}\n`), ["someone"]).length, 1, line);
  }
  ok(outOfReach.every((path) => existsSync(new URL(`../../${path}`, import.meta.url))), "a file moved: update outOfReach");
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
  update();
  deepStrictEqual([readFileSync(join(loop.folder, source), "utf8"), readFileSync(join(loop.folder, "workflow/tests/old.test.ts"), "utf8")], ["theirs\n", "mine\n"]);
  loop.onMain({ "package-lock.json": "{}\n" });
  throws(update, /npm ci/);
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

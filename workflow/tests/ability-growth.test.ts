import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { InMemoryStore } from "@langchain/langgraph";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { Worktrees } from "../src/git/worktrees.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { SetupError } from "../src/host/setup-error.js";
import { gitHubHost } from "../src/publication/pull-request-host.js";
import { notDue, readAbilities, readGap, type Ability } from "../src/self/ability-history.js";
import { readTrial } from "../src/self/ability-prompts.js";
import { judgeTrial } from "../src/self/ability-trial.js";
import { bringsProgram, programDiffers, updateBlocker, updateCheckout } from "../src/self/checkout-update.js";
import { abilityWork, developAbility, type AbilityDependencies } from "../src/self/develop-ability.js";
import type { checkRepair } from "../src/self/self-checks.js";
import { guardRepair } from "../src/self/self-scope.js";
import { FakeAgents, type Reply } from "./discovery-harness.js";
import { publishingRepository } from "./publication-fixtures.js";
import { scratch } from "./diagnosis-fixtures.js";
import { solidPng } from "./widening-fixtures.js";

const tool = "parity/src/Parity.Capture/Actions/Twist.cs";
const schema = "contracts/schemas/parity-cases.schema.json";
const generated = "contracts/generated/typescript/parity-cases.ts";
const oldTest = "parity/tests/Parity.Tests/ActionTests.cs";
const change = { [tool]: "class Twist {}\n", [schema]: "{ \"twist\": 1 }\n", "workflow/tests/twist.test.ts": "test\n", "parity/tests/Parity.Tests/TwistTests.cs": "class TwistTests {}\n" };
const items = ["frmMain.knobA", "frmMain.knobB"];
const plan = { outcome: "build", gap: "No action twists a knob.", reason: "It brings both.", title: "Twist knobs", items, instructions: ["Add it."], test: "Twists.", trial: "Twist one." };
const trial = JSON.stringify({ case: "build-a", actions: [{ type: "capture", name: "before" }, { type: "twist", name: "knobA" }, { type: "capture", name: "after" }] });
const approve = { verdict: "approve", findings: [], summary: "Sound." };
const report = (groups: readonly { reason: string; items: readonly string[] }[], met = false) => ({ met, kinds: {}, outOfReach: { controls: groups.map((group) => ({ ...group, count: group.items.length })) } });

/** What a run of the trial leaves: both apps' captures, the original's changed by `pixels` between them. */
function trialRun(folder: string, pixels: number, valid = true) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "coverage.json"), JSON.stringify({ valid, invalidReasons: valid ? [] : ["twist: no knob"] }));
  writeFileSync(join(folder, "before.png"), solidPng(4, 4));
  writeFileSync(join(folder, "after.png"), solidPng(4, 4, Array.from({ length: pixels }, (_, index) => index)));
  writeFileSync(join(folder, "results.json"), JSON.stringify({
    results: ["before", "after"].map((capture) => ({ capture, passed: capture === "before", canonicalCapture: `${capture}.png`, candidateCapture: `${capture}.png` })),
  }));
  return { status: valid ? 1 as const : 2 as const, runFolder: folder };
}

type Script = {
  readonly plans?: readonly unknown[];
  readonly rounds?: readonly Readonly<Record<string, string>>[];
  /** How many pixels change in each trial; null for one whose action failed. */
  readonly trials?: readonly (number | null)[];
  readonly report?: unknown;
};

function harness(script: Script = {}) {
  const repository = publishingRepository({
    [oldTest]: "[Fact]\nAssert.True(a);\n", [schema]: "{}\n", [generated]: "old\n", "workflow/src/evals/grader.ts": "old\n",
  });
  const root = scratch("workflow-ability-");
  const threadFolder = (thread: string) => join(root, thread);
  const cover = (thread: string, given: unknown) => {
    mkdirSync(threadFolder(thread), { recursive: true });
    writeFileSync(join(threadFolder(thread), "coverage.json"), JSON.stringify(given));
  };
  cover("wf-1", script.report ?? report([{ reason: "no action", items }]));
  const caseFile = join(root, "characters.json");
  writeFileSync(join(root, "a.chum"), "<character />");
  writeFileSync(caseFile, JSON.stringify({ startupDelaySeconds: 3, settleMilliseconds: 300, sequences: {}, buildActions: [{ type: "capture", name: "common" }], careerActions: [], characters: [{ path: "a.chum", mode: "build" }] }));
  const rounds = script.rounds ?? [change];
  let [planned, round, tried] = [0, 0, 0];
  const fake = new FakeAgents((job: AgentJob<unknown>): Reply => {
    if (job.kind === "self-plan") return { answer: script.plans?.[Math.min(planned++, script.plans.length - 1)] ?? plan };
    if (job.kind === "self-review") return { answer: approve };
    for (const [path, text] of Object.entries(rounds[Math.min(round++, rounds.length - 1)]!)) {
      mkdirSync(dirname(join(job.workspace.folder, path)), { recursive: true });
      writeFileSync(join(job.workspace.folder, path), text);
    }
    return { answer: { outcome: "changed", reason: "As planned.", summary: "Twists knobs.", trial } };
  });
  const selfFolder = join(root, "self");
  const checks: Parameters<typeof checkRepair>[0][] = [];
  const cases: string[] = [];
  let clock = Date.parse("2026-12-24T10:00:00Z");
  let ids = 0;
  const dependencies: AbilityDependencies = {
    agents: () => fake, worktrees: new Worktrees(repository.git, repository.folder), createScratchFolder, now: () => new Date(clock), log: (line) => repository.lines.push(line),
    git: repository.git, store: new InMemoryStore(), settings: resolveAgentSettings(undefined, {}), repositoryRoot: repository.folder, selfFolder, newAbilityId: () => `ability-${++ids}`,
    names: ["DESKTOP-1"], host: gitHubHost(repository.git, repository.gh), threadFolder, caseFile,
    node: async (folder, args) => {
      if (args[0]!.startsWith("contracts/")) writeFileSync(join(folder, generated), `from ${readFileSync(join(folder, schema), "utf8")}`);
      return { passed: true, output: "" };
    },
    check: async (request) => {
      checks.push(request);
      return null;
    },
    runTrial: async (request) => {
      ok(existsSync(join(request.tree, tool)));
      cases.push(readFileSync(request.caseFile, "utf8"));
      const pixels = (script.trials ?? [2])[Math.min(tried++, (script.trials?.length ?? 1) - 1)]!;
      return trialRun(join(root, `run-${tried}`), pixels ?? 0, pixels !== null);
    },
    update: (commit, branch) => updateCheckout(repository.git, repository.folder, commit, branch, join(selfFolder, "aside")), blocker: (commit, branch) => updateBlocker(repository.git, repository.folder, commit, branch),
    programDiffers: (commit) => programDiffers(repository.git, repository.folder, commit), bringsProgram: (commit) => bringsProgram(repository.git, commit),
    runFiles: () => ({ folders: [], loopJson: "{}" }), sleep: async (milliseconds) => void (clock += milliseconds), stopRequested: () => false,
  };
  const history = () => readAbilities(selfFolder).map((item) => [item.abilityId, item.outcome]);
  const why = (thread = "wf-1") => abilityWork(dependencies.host, selfFolder, threadFolder(thread), thread, new Date(clock));
  return {
    ...repository, fake, dependencies, history, checks, cases, cover, why, pass: (milliseconds: number) => void (clock += milliseconds),
    develop: (request: { thread?: string; isIdle?: boolean } = {}) => developAbility(dependencies, { loopId: "loop-1", thread: "wf-1", isIdle: false, ...request }),
  };
}

test("an ability the coverage lacks is found, written, tried on both apps and proposed, and never merged by the loop", async () => {
  const loop = harness();
  match(loop.why()!, /2 items/);
  const result = await loop.develop();
  const [pull] = loop.pulls;
  deepStrictEqual([result.goOn, result.waitsFor, loop.history(), loop.pulls.length], [false, pull?.url, [["ability-1", "proposed"]], 1], result.reason);
  deepStrictEqual([pull!.branch, pull!.title, pull!.state, loop.calls.includes("pr merge")], ["loop-proposal/ability-1", "Loop proposal: Twist knobs", "OPEN", false]);
  ok(pull!.body.includes("- frmMain.knobA") && pull!.body.includes("the two apps differ in `after`"), pull!.body);
  equal(loop.plain("show", `${loop.plain("ls-remote", "origin", "refs/heads/loop-proposal/ability-1").split("\t")[0]}:${generated}`), 'from { "twist": 1 }');
  deepStrictEqual(JSON.parse(loop.cases[0]!).characters.map((item: { actions: { type: string }[] }) => item.actions.map((action) => action.type)), [["capture", "twist", "capture"]]);
  deepStrictEqual(loop.checks.map((item) => [item.isAbility, item.tests.length]), [[true, 2]]);
  let refused = "";
  try {
    loop.dependencies.host.merge(pull!.number, "x");
  } catch (error) {
    refused = (error as Error).message;
  }
  match(refused, /does not merge pull requests from the branch loop-proposal/);
});

test("the loop goes on while the proposal is open, and takes the program once somebody merged it", async () => {
  const loop = harness();
  await loop.develop();
  loop.cover("wf-2", report([{ reason: "no action", items }]));
  equal(loop.why("wf-2"), null);
  const jobs = loop.fake.calls.length;
  ok((await loop.develop({ thread: "wf-2", isIdle: true })).waitsFor !== undefined);
  equal(loop.fake.calls.length, jobs);
  loop.onMain(change);
  loop.pulls[0] = { ...loop.pulls[0]!, state: "MERGED" };
  match(loop.why("wf-2")!, /merged or closed/);
  const result = await loop.develop({ thread: "wf-2" });
  deepStrictEqual([result.goOn, loop.history(), readFileSync(join(loop.folder, tool), "utf8")], [true, [["ability-1", "merged"]], change[tool]], result.reason);
});

test("a proposal closed with a remark leads to another try that knows it", async () => {
  const loop = harness();
  await loop.develop();
  loop.pulls[0] = { ...loop.pulls[0]!, state: "CLOSED", comments: [{ authorAssociation: "NONE", body: "stranger" }, { authorAssociation: "OWNER", body: "It twists the wrong way." }] };
  await loop.develop({ isIdle: true });
  deepStrictEqual(loop.history(), [["ability-1", "not_merged"], ["ability-2", "proposed"]]);
  const { prompt } = loop.fake.calls.filter((call) => call.kind === "self-plan").at(-1)!;
  ok(/Twist knobs: not_merged, its proposal was closed without a merge: It twists the wrong way\./.test(prompt) && !prompt.includes("stranger"));
});

test("an ability that fails or shows nothing in the real app goes back to the developer", async () => {
  const loop = harness({ rounds: [change, { [tool]: "class Twist { }\n" }, { [tool]: "class Twist {  }\n" }], trials: [null, null, 0, 0, 1] });
  await loop.develop();
  const feedback = loop.fake.calls.filter((call) => call.kind === "self-dev").map((call) => /WHAT DID NOT PASS: its use in the real app .*\n(.*)/.exec(call.prompt)?.[1] ?? null);
  deepStrictEqual([feedback[0], loop.history()], [null, [["ability-1", "proposed"]]]);
  match(feedback[1]!, /failed in the real app: twist: no knob/);
  match(feedback[2]!, /looks the same/);
});

test("a change that weakens an existing test or reaches what is out of reach is refused before it is reviewed", async () => {
  const loop = harness({ rounds: [{ ...change, [oldTest]: "[Fact]\n", "workflow/goals/coverage.json": "{}\n", [generated]: "mine\n" }, { [oldTest]: "[Fact]\nAssert.True(b);\n" }] });
  await loop.develop();
  const second = loop.fake.calls.filter((call) => call.kind === "self-dev")[1]!.prompt;
  ok(second.includes("it has fewer assertions than before") && second.includes("workflow/goals/coverage.json is out of the loop's reach"), second.slice(-900));
  deepStrictEqual([loop.history(), loop.checks[0]!.existing, loop.fake.calls.filter((call) => call.kind === "self-review").length], [[["ability-1", "proposed"]], [oldTest], 1]);
});

test("with nothing missing, or an answer only a person has, no code is written and the loop goes on", async () => {
  const enough = harness({ plans: [{ ...plan, outcome: "enough", reason: "More cases do." }] });
  match((await enough.develop()).reason, /More cases do/);
  enough.cover("wf-2", report([{ reason: "no action", items }]));
  deepStrictEqual([enough.history(), enough.why("wf-2"), enough.fake.calls.length], [[["ability-1", "enough"]], null, 1]);
  const person = harness({ plans: [{ ...plan, outcome: "needs_person", reason: "Which knob is meant?" }] });
  match((await person.develop()).reason, /Which knob is meant/);
  deepStrictEqual([person.history(), person.pulls.length], [[["ability-1", "needs_person"]], 0]);
  for (const given of [report([{ reason: "no action", items }], true), report([]), { met: false }]) {
    const none = harness({ report: given });
    deepStrictEqual([none.why(), (await none.develop()).goOn, none.fake.calls.length], [null, false, 0]);
  }
});

test("a failure of GitHub loses no approved ability, and says nothing about a proposal", async () => {
  const loop = harness();
  const { host } = loop.dependencies;
  const failing = { ...loop.dependencies, host: { ...host, open: () => { throw new SetupError("gh pr create failed"); } } };
  const result = await developAbility(failing, { loopId: "loop-1", thread: "wf-1", isIdle: false });
  deepStrictEqual([result.isUnknown, loop.history()], [true, [["ability-1", "waiting"]]]);
  match(loop.why()!, /still has to be opened/);
  await loop.develop();
  deepStrictEqual([loop.history(), loop.pulls.length, loop.fake.calls.length], [[["ability-1", "proposed"]], 1, 3]);
});

test("tries are limited by thread, gap and day", () => {
  const folder = scratch("workflow-gap-");
  writeFileSync(join(folder, "coverage.json"), JSON.stringify(report([{ reason: "a", items: ["y", "x"] }, { reason: "b", items: ["x"] }])));
  const gap = readGap(folder, "wf-9")!;
  deepStrictEqual(gap.items, ["x", "y"]);
  const now = new Date("2026-12-24T10:00:00Z");
  const ability = (outcome: Ability["outcome"], change: Partial<Ability> = {}): Ability => ({
    abilityId: "ability-1", loopId: "l", thread: "wf-1", signature: gap.signature, startedUtc: "2026-12-22T10:00:00Z", endedUtc: null, title: "", outcome, reason: null, pullRequest: null, commit: null, ...change,
  });
  const today = { startedUtc: "2026-12-24T09:00:00Z", signature: "other" };
  for (const [history, isIdle, expected] of [
    [[], false, null], [[ability("gave_up"), ability("merged")], false, null], [Array(3).fill(ability("gave_up")), false, /3 tries within a week/], [Array(3).fill(ability("gave_up", today)), false, /within a day/],
    [Array(9).fill(ability("blocked", today)), false, null], [[ability("gave_up", { thread: "wf-9" })], false, /was looked at/], [[ability("gave_up", { thread: "wf-9" })], true, null],
    [[ability("blocked", { thread: "wf-9" })], true, /was looked at/], [[ability("proposed")], true, /is proposed/],
  ] as const) {
    const reason = notDue(history, gap, now, isIdle);
    if (expected === null) equal(reason, null);
    else match(reason!, expected);
  }
});

test("a trial needs a known case and an action between its two captures, and a visible effect", () => {
  equal(typeof readTrial(trial, ["build-a"]), "object");
  const captures = [{ type: "capture", name: "before" }, { type: "capture", name: "after" }];
  for (const [text, expected] of [
    ["{", /not JSON/], [trial, /no case .build-a./], [JSON.stringify({ case: "build-a", actions: [...captures, { type: "twist" }] }), /nothing is done/],
    [JSON.stringify({ case: "build-a", actions: [captures[0], { type: "twist" }, { type: "twist" }] }), /captures are not/],
  ] as const) match(readTrial(text, expected.source.includes("no case") ? [] : ["build-a"]) as string, expected);
  const folder = scratch("workflow-trial-");
  deepStrictEqual(judgeTrial(trialRun(join(folder, "a"), 1)), { problem: null, differing: ["after"] });
  match(judgeTrial(trialRun(join(folder, "b"), 0)).problem!, /looks the same/);
});

test("an ability reaches the contracts and the tests that deny it, but no goal, known difference, publishing test or CI, and takes no test case away", () => {
  const file = (path: string, change: "added" | "modified" | "deleted" = "modified") => ({ path, change, before: null, after: null, added: 1, removed: 0, binary: false });
  const patch = (files: readonly ReturnType<typeof file>[], text = "") => ({ files, others: [], text, added: files.length, removed: 0 });
  const good = [file(tool, "added"), file("workflow/tests/twist.test.ts", "added"), file("parity/tests/Parity.Tests/TwistTests.cs", "added")];
  for (const path of [schema, generated, "contracts/generated/csharp/ParityCases.g.cs", "contracts/examples/parity-cases.example.json", oldTest, "parity/tests/Parity.Tests/Fakes/ScriptedUiDriver.cs", "workflow/tests/case-plan.test.ts"]) {
    deepStrictEqual(guardRepair(patch([...good, file(path)]), [], "ability"), [], path);
    ok(guardRepair(patch([...good, file(path)]), [], "proposal").length > 0, path);
  }
  deepStrictEqual(guardRepair(patch([...good, file("parity/tests/Parity.Hosted.Tests/TwistTests.cs", "added")]), [], "ability"), []);
  for (const given of [
    file("workflow/goals/coverage.json"), file(".github/workflows/ci.yml"), file("workflow/tests/known-differences.test.ts"), file("workflow/tests/ability-growth.test.ts"), file("workflow/tests/self-repair.test.ts"),
    file("workflow/tests/tuning-publication.test.ts"), file("parity/tests/Parity.Hosted.Tests/KnownDifferencesTests.cs"), file(oldTest, "deleted"), file(schema, "deleted"), file("contracts/scripts/generate.mjs"),
    file("contracts/tests/round-trip.test.ts"), file("workflow/src/self/self-scope.ts"), file("package.json"), file("parity/inventory/scope.json"),
  ]) ok(guardRepair(patch([...good, given]), [], "ability").length > 0, given.path);
  const edit = (...lines: string[]) => guardRepair(patch([...good, file(oldTest)], `diff --git a/${oldTest} b/${oldTest}\n--- a/${oldTest}\n+++ b/${oldTest}\n@@ -1,${lines.filter((line) => line.startsWith("-")).length} +1,${lines.filter((line) => line.startsWith("+")).length} @@\n${lines.join("\n")}\n`), [], "ability");
  deepStrictEqual(edit("-Assert.Equal(3, count);", "+Assert.Equal(4, count);"), []);
  match(edit("-Assert.Equal(3, count);", "+int a = 3;").join(), /fewer assertions/);
  match(edit("-[Fact]", "+// [Fact]").join(), /may not go/);
  match(edit('+[Fact(Skip = "later")]').join(), /may not be skipped/);
});

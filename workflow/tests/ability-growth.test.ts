import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import type { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { InMemoryStore } from "@langchain/langgraph";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { Worktrees } from "../src/git/worktrees.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { harnessRoot } from "../src/harness-root.js";
import { SetupError } from "../src/host/setup-error.js";
import { processOpenSpecCli, type OpenSpecCli } from "../src/fixes/fix-archiver.js";
import { failureText, gitHubHost, type GateState } from "../src/publication/pull-request-host.js";
import { trialPauses } from "../src/loop-driver/host-trial.js";
import { setPaused } from "../src/loop/loop-control.js";
import { notDue, readAbilities, readGap, recordAbility, type Ability } from "../src/self/ability-history.js";
import { objectionTo } from "../src/self/ability-revision.js";
import { readTrial } from "../src/self/ability-prompts.js";
import { judgeTrial } from "../src/self/ability-trial.js";
import { littleRoom, subscriptionUse, weeklyUse } from "../src/self/subscription-use.js";
import { bringsProgram, programDiffers, updateBlocker, updateCheckout } from "../src/self/checkout-update.js";
import { abilityWork, developAbility, type AbilityDependencies, type AbilityRequest } from "../src/self/develop-ability.js";
import type { checkRepair } from "../src/self/self-checks.js";
import { commitPatch, type Patch } from "../src/repair/patch.js";
import { guardRepair, sizeOf } from "../src/self/self-scope.js";
import { weakenedTests } from "../src/self/weakened-tests.js";
import { FakeAgents, type Reply } from "./discovery-harness.js";
import { standInOpenSpec } from "./openspec-stand-in.js";
import { publishingRepository } from "./publication-fixtures.js";
import { scratch } from "./diagnosis-fixtures.js";
import { solidPng } from "./widening-fixtures.js";
import { fixtureRules, showsRules } from "./review-rules-fixtures.js";

const tool = "parity/src/Parity.Capture/Actions/Twist.cs";
const schema = "contracts/schemas/parity-cases.schema.json";
const generated = "contracts/generated/typescript/parity-cases.ts";
const oldTest = "parity/tests/Parity.Tests/ActionTests.cs";
const change = { [tool]: "class Twist {}\n", [schema]: "{ \"twist\": 1 }\n", "workflow/tests/twist.test.ts": "test\n", "parity/tests/Parity.Tests/TwistTests.cs": "class TwistTests {}\n" };
const items = ["frmMain.knobA", "frmMain.knobB"];
const plan = { outcome: "build", gap: "No action twists a knob.", reason: "It brings both.", title: "Twist knobs", items, instructions: ["Add it."], test: "Twists.", trial: "Twist one." };
const windowTest = "parity/tests/Parity.Hosted.Tests/TwistWindowTests.cs";
const trial = JSON.stringify({ case: "build-a", actions: [{ type: "capture", name: "before" }, { type: "twist", name: "knobA" }, { type: "capture", name: "after" }] });
const specText = "## ADDED Requirements\n\n### Requirement: Knobs are twisted\nA case SHALL twist a knob.\n\n#### Scenario: A knob\n- **WHEN** a case twists a knob\n- **THEN** both apps show it\n";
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
  /** The text for the specs that each round writes; none when empty, and by default a sound one. */
  readonly specs?: readonly string[];
  readonly openSpec?: OpenSpecCli;
  readonly plans?: readonly unknown[];
  readonly rounds?: readonly Readonly<Record<string, string>>[];
  /** How many pixels change in each trial; null for one whose action failed. */
  readonly trials?: readonly (number | null)[];
  readonly report?: unknown;
  /** What the trial comes to with the unchanged tool. */
  readonly gate?: (commit: string) => GateState;
  readonly log?: string;
  /** The generated contract as the default branch has it. */
  readonly generated?: string;
  /** The trial of each round; by default the same. */
  readonly trialOf?: (round: number) => string;
  /** What each run of its window tests shows. */
  readonly windows?: readonly (string | null)[];
  /** Whether they do not even build. */
  readonly isUnbuilt?: boolean;
  /** Whether the subscription has little room. */
  readonly isLimited?: boolean;
  /** What the coverage counts of each trial that passed; by default the first planned item, and a text for a failure to count. */
  readonly counts?: readonly (readonly string[] | string)[];
  readonly withoutTool?: Awaited<ReturnType<AbilityDependencies["runTrial"]>>;
};

function harness(script: Script = {}) {
  const repository = publishingRepository({
    [oldTest]: "[Fact]\nAssert.True(a);\n", [schema]: "{}\n", [generated]: script.generated ?? "old\n", "workflow/src/evals/grader.ts": "old\n",
  }, { gate: script.gate ?? (() => "pending"), log: script.log ?? "" });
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
    const specs = /openspec\/changes\/\S+\/specs\//.exec(job.prompt)![0];
    for (const [path, text] of Object.entries({ ...(script.specs?.[round] === "" ? {} : { [`${specs}twisting/spec.md`]: script.specs?.[round] ?? specText }), ...rounds[Math.min(round++, rounds.length - 1)]! })) {
      mkdirSync(dirname(join(job.workspace.folder, path)), { recursive: true });
      writeFileSync(join(job.workspace.folder, path), text);
    }
    return { answer: { outcome: "changed", reason: "As planned.", summary: "Twists knobs.", trial: script.trialOf?.(round) ?? trial } };
  });
  const selfFolder = join(root, "self");
  const checks: Parameters<typeof checkRepair>[0][] = [];
  const cases: string[] = [];
  const windows: (readonly string[])[] = [];
  const counted: string[] = [];
  let clock = Date.parse("2026-12-24T10:00:00Z");
  let ids = 0;
  const dependencies: AbilityDependencies = {
    agents: () => fake, worktrees: new Worktrees(repository.git, repository.folder), createScratchFolder, quota: new QuotaWaiter("process-1", async () => {}), now: () => new Date(clock), log: (line) => repository.lines.push(line),
    git: repository.git, store: new InMemoryStore(), settings: resolveAgentSettings(undefined, {}), isLimited: () => script.isLimited ?? true, repositoryRoot: repository.folder, selfFolder, newAbilityId: () => `ability-${++ids}`,
    names: ["DESKTOP-1"], reviewRules: () => fixtureRules, host: gitHubHost(repository.git, repository.gh), threadFolder, caseFile,
    node: async (folder, args) => {
      if (args[0]!.startsWith("contracts/")) writeFileSync(join(folder, generated), `from ${readFileSync(join(folder, schema), "utf8")}`.replace(/\n/g, "\r\n"));
      return { passed: true, output: "" };
    },
    openSpec: script.openSpec ?? standInOpenSpec,
    check: async (request) => {
      checks.push(request);
      return null;
    },
    runTrial: async (request) => {
      if (!existsSync(join(request.tree, tool))) return script.withoutTool ?? { problem: "exited with 3: unknown action twist" };
      cases.push(readFileSync(request.caseFile, "utf8"));
      const pixels = (script.trials ?? [2])[Math.min(tried++, (script.trials?.length ?? 1) - 1)]!;
      if (pixels === -1) return { problem: "exited with 3: the case file is wrong" };
      return trialRun(join(root, `run-${tried}`), pixels ?? 0, pixels !== null);
    },
    countTrial: async ({ tree, runFolder }) => {
      ok(existsSync(join(tree, tool)), "the changed program counts, not the unchanged one");
      const count = (script.counts ?? [[items[0]!]])[Math.min(counted.push(runFolder), script.counts?.length ?? 1) - 1]!;
      return typeof count === "string" ? { problem: count } : { covered: count };
    },
    runWindowTests: async ({ tree, classes }) => {
      ok(existsSync(join(tree, windowTest)));
      windows.push(classes);
      const problem = (script.windows ?? [null])[Math.min(windows.length, script.windows?.length ?? 1) - 1]!;
      return { problem, ...(problem === null || script.isUnbuilt === true ? {} : { failed: [problem.split(":")[0]!] }) };
    },
    update: (commit, branch) => updateCheckout(repository.git, repository.folder, commit, branch, join(selfFolder, "aside")), blocker: (commit, branch) => updateBlocker(repository.git, repository.folder, commit, branch),
    programDiffers: (commit) => programDiffers(repository.git, repository.folder, commit), bringsProgram: (commit) => bringsProgram(repository.git, commit),
    runFiles: () => ({ folders: [], loopJson: "{}" }), sleep: async (milliseconds) => void (clock += milliseconds), stopRequested: () => false,
  };
  const history = () => readAbilities(selfFolder).map((item) => [item.abilityId, item.outcome]);
  const why = (thread = "wf-1") => abilityWork(dependencies.host, selfFolder, threadFolder(thread), thread, new Date(clock), dependencies.isLimited);
  return {
    ...repository, fake, dependencies, history, checks, cases, counted, windows, cover, why, pass: (milliseconds: number) => void (clock += milliseconds),
    develop: (request: Partial<AbilityRequest> = {}) => developAbility(dependencies, { loopId: "loop-1", thread: "wf-1", isIdle: false, ...request }),
  };
}

test("an ability the coverage lacks is found, written, tried on both apps and proposed, and never merged by the loop", async () => {
  const loop = harness();
  match(loop.why()!, /2 items/);
  const result = await loop.develop();
  const [pull] = loop.pulls;
  deepStrictEqual([result.goOn, result.waitsFor, loop.history(), loop.pulls.length], [false, pull?.url, [["ability-1", "proposed"]], 1], result.reason);
  deepStrictEqual([pull!.branch, pull!.title, pull!.state, loop.calls.includes("pr merge")], ["loop-proposal/ability-1", "Loop proposal: Twist knobs", "OPEN", false]);
  ok(pull!.body.includes("- frmMain.knobA") && pull!.body.includes("knobA\",") === false && /## Trial[\s\S]*twist/.test(pull!.body) && pull!.body.includes("the two apps differ in `after`"), pull!.body);
  equal(loop.plain("show", `${loop.plain("ls-remote", "origin", "refs/heads/loop-proposal/ability-1").split("\t")[0]}:${generated}`), 'from { "twist": 1 }');
  deepStrictEqual(JSON.parse(loop.cases[0]!).characters.map((item: { actions: { type: string }[] }) => item.actions.map((action) => action.type)), [["capture", "twist", "capture"]]);
  deepStrictEqual(loop.checks.map((item) => [item.isAbility, item.tests.length]), [[true, 2]]);
  showsRules(loop.fake.calls, "self-dev", ["The program rule.", "The program's other rule."]);
  showsRules(loop.fake.calls, "self-review", ["The program rule."]);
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
  // A failure between the merge and the update forgets nothing.
  const { host } = loop.dependencies;
  const failed = await developAbility({ ...loop.dependencies, host: { ...host, fetch: () => { throw new SetupError("git fetch failed"); } } }, { loopId: "loop-1", thread: "wf-2", isIdle: true });
  deepStrictEqual([failed.goOn, failed.isUnknown, loop.history()], [false, true, [["ability-1", "proposed"]]]);
  const result = await loop.develop({ thread: "wf-2" });
  deepStrictEqual([result.goOn, loop.history(), readFileSync(join(loop.folder, tool), "utf8")], [true, [["ability-1", "merged"]], change[tool]], result.reason);
});

test("a proposal closed with a remark leads to another try that knows it", async () => {
  const loop = harness();
  await loop.develop();
  loop.pulls[0] = { ...loop.pulls[0]!, state: "CLOSED", comments: [{ authorAssociation: "NONE", body: "stranger" }, { authorAssociation: "OWNER", body: "It twists the wrong way." }] };
  const { host } = loop.dependencies;
  const down = await developAbility({ ...loop.dependencies, host: { ...host, list: () => { throw new SetupError("gh failed"); } } }, { loopId: "loop-1", thread: "wf-1", isIdle: true });
  deepStrictEqual([down.waitsFor, down.isUnknown], [loop.pulls[0]!.url, true]);
  await loop.develop({ isIdle: true });
  deepStrictEqual(loop.history(), [["ability-1", "not_merged"], ["ability-2", "proposed"]]);
  const { prompt } = loop.fake.calls.filter((call) => call.kind === "self-plan").at(-1)!;
  ok(/Twist knobs: not_merged, its proposal was closed without a merge: It twists the wrong way\./.test(prompt) && !prompt.includes("stranger"));
});

test("an ability that fails or shows nothing in the real app goes back to the developer", async () => {
  const loop = harness({ rounds: [change, { [tool]: "class Twist { }\n" }, { [tool]: "class Twist {  }\n" }], trials: [null, -1, 0, 0, 1] });
  await loop.develop();
  const feedback = loop.fake.calls.filter((call) => call.kind === "self-dev").map((call) => /WHAT DID NOT PASS: its use in the real app .*\n(.*)/.exec(call.prompt)?.[1] ?? null);
  deepStrictEqual([feedback[0], loop.history()], [null, [["ability-1", "proposed"]]]);
  match(feedback[1]!, /exited with 3: the case file is wrong/);
  match(feedback[2]!, /looks the same/);
});

test("an ability whose trial the coverage does not count goes back to the developer, however well it looks", async () => {
  const loop = harness({
    rounds: [change, { [tool]: "class Twist { int a; }\n" }, { [tool]: "class Twist { int b; }\n" }], trials: [2], counts: [["frmMain.other"], "Error: no such field", [items[1]!, "frmMain.other"]],
  });
  await loop.develop();
  const feedback = loop.fake.calls.filter((call) => call.kind === "self-dev").map((call) => call.prompt);
  match(feedback[1]!, /WHAT DID NOT PASS: its use in the real app[\s\S]+counts none of the plan's items[\s\S]+frmMain\.knobA, frmMain\.knobB\./);
  match(feedback[2]!, /fails to measure what it covers:\nError: no such field/);
  deepStrictEqual([loop.counted.length, loop.history()], [3, [["ability-1", "proposed"]]]);
  match(loop.pulls[0]!.body, /the coverage counts 1 of the items above/);
});

test("a change that weakens an existing test or reaches what is out of reach is refused before it is reviewed", async () => {
  const loop = harness({ rounds: [{ ...change, [oldTest]: "[Fact]\n", "workflow/goals/coverage.json": "{}\n", [generated]: "mine\n" }, { [oldTest]: "[Fact]\nAssert.True(b);\n" }] });
  await loop.develop();
  const second = loop.fake.calls.filter((call) => call.kind === "self-dev")[1]!.prompt;
  ok(second.includes("fewer assertions than before") && second.includes("workflow/goals/coverage.json is out of the loop's reach"), second.slice(-900));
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
    [[], false, null], [[ability("gave_up"), ability("merged")], false, null], [Array(3).fill(ability("gave_up")), false, /3 tries within a week/], [Array(3).fill(ability("gave_up", today)), false, /worked on within a day/],
    [Array(9).fill(ability("blocked", today)), false, null], [Array(3).fill(ability("blocked", { ...today, title: "Twist" })), false, /cut short within a day/], [[ability("gave_up", { thread: "wf-9" })], false, /was looked at/], [[ability("gave_up", { thread: "wf-9" })], true, null],
    [[ability("blocked", { thread: "wf-9" })], true, /was looked at/], [[ability("proposed")], true, /is proposed/],
  ] as const) {
    const reason = notDue(history, gap, now, isIdle, () => true);
    // With room in the subscription only the daily limit goes: the others stop a repetition.
    const withRoom = notDue(history, gap, now, isIdle, () => false);
    equal(withRoom, expected !== null && expected.source.startsWith("worked on within a day") ? null : reason);
    if (expected === null) equal(reason, null);
    else match(reason!, expected);
  }
});

test("past a day's tries, the loop hands over and builds an ability only with room in the subscription", async () => {
  for (const isLimited of [true, false]) {
    const loop = harness({ isLimited });
    for (const abilityId of ["ability-a", "ability-b", "ability-c"]) {
      recordAbility(loop.dependencies.selfFolder, {
        abilityId, loopId: "loop-1", thread: "wf-0", signature: "other", startedUtc: "2026-12-24T09:00:00Z", endedUtc: "2026-12-24T09:10:00Z", title: "T", outcome: "gave_up", reason: null, pullRequest: null, commit: null,
      });
    }
    equal(loop.why() === null, isLimited);
    await loop.develop();
    deepStrictEqual(loop.history().slice(3), isLimited ? [] : [["ability-1", "proposed"]]);
  }
});

test("a trial needs a known case and an action between its two captures, and a visible effect", () => {
  equal(typeof readTrial(trial, ["build-a"]), "object");
  const captures = [{ type: "capture", name: "before" }, { type: "capture", name: "after" }];
  for (const [text, expected] of [
    ["{", /not JSON/], [trial, /no case .build-a./], [JSON.stringify({ case: "build-a", actions: [...captures, { type: "twist" }] }), /nothing is done/],
    [JSON.stringify({ case: "build-a", actions: [captures[0], { type: "twist", optional: true }, captures[1]] }), /never optional/],
    [JSON.stringify({ case: "build-a", actions: [captures[0], { type: "twist" }, { type: "twist" }] }), /captures are not/],
  ] as const) match(readTrial(text, expected.source.includes("no case") ? [] : ["build-a"]) as string, expected);
  const folder = scratch("workflow-trial-");
  deepStrictEqual(judgeTrial(trialRun(join(folder, "a"), 1)), { problem: null, differing: ["after"] });
  match(judgeTrial(trialRun(join(folder, "b"), 0)).problem!, /looks the same/);
  match(judgeTrial({ status: 0, runFolder: join(folder, "none") }).problem!, /cannot be read/);
});

test("a failed trial says which action failed on which side and why", () => {
  const folder = scratch("workflow-trial-");
  const failed = (name: string, invalidReasons: readonly string[], cases: unknown) => {
    const run = trialRun(join(folder, name), 1, false);
    writeFileSync(join(run.runFolder, "coverage.json"), JSON.stringify({ valid: false, invalidReasons, ...(cases === undefined ? {} : { cases }) }));
    return judgeTrial(run).problem!.split("\n").slice(1);
  };
  const side = (name: string, change: object) => ({ side: name, contiguous: true, notRun: 0, failures: [], ...change });
  const codes = ["failure:build-a/canonical", "capture-without-file:build-a/candidate"];
  const failure = { index: 1, action: "twist:knobA", kind: "knob-stuck", reason: "No knob 'knobA' turned within 5 s." };
  // The kind is one the changed tool brought.
  deepStrictEqual(failed("action", codes, [{ sides: [side("canonical", { failures: [failure], notRun: 1 }), side("candidate", {})] }]), [
    "canonical: 1 twist:knobA (knob-stuck): No knob 'knobA' turned within 5 s.", "canonical: 1 actions not run", codes[1],
  ]);
  deepStrictEqual(failed("startup", ["failure:build-a/candidate"], [{ sides: [side("candidate", { startupFailure: "The app did not start.", notRun: 3 })] }]), [
    "candidate: The app did not start.", "candidate: 3 actions not run",
  ]);
  for (const [name, cases] of [["none", undefined], ["other", [{ sides: "a new shape" }]]] as const) deepStrictEqual(failed(name, codes, cases), codes);
  deepStrictEqual(failed("silent", [], []), ["status 2"]);
});

test("an ability reaches the contracts and the tests that deny it, but no goal, known difference, publishing test or CI, and takes no test case away", () => {
  const file = (path: string, change: "added" | "modified" | "deleted" = "modified") => ({ path, change, before: null, after: null, added: 1, removed: 0, binary: false });
  const patch = (files: readonly ReturnType<typeof file>[], text = "") => ({ files, others: [], text, added: files.length, removed: 0 });
  const folder = scratch("workflow-layout-");
  const lay = (path: string, before: string, after: string) => {
    for (const [side, text] of [["before", before], ["after", after]] as const) {
      mkdirSync(dirname(join(folder, side, path)), { recursive: true });
      writeFileSync(join(folder, side, path), text);
    }
  };
  const guard = (files: Parameters<typeof patch>[0], reach: "ability" | "proposal" = "ability") => guardRepair(patch(files), [], reach, folder);
  const good = [file(tool, "added"), file("workflow/tests/twist.test.ts", "added"), file("parity/tests/Parity.Tests/TwistTests.cs", "added")];
  for (const path of [schema, generated, "contracts/generated/csharp/ParityCases.g.cs", "contracts/examples/parity-cases.example.json", oldTest, "parity/tests/Parity.Tests/Fakes/ScriptedUiDriver.cs", "workflow/tests/case-plan.test.ts"]) {
    lay(path, "", "");
    deepStrictEqual(guard([...good, file(path)]), [], path);
    ok(guard([...good, file(path)], "proposal").length > 0, path);
  }
  const hosted = "parity/tests/Parity.Hosted.Tests/TwistTests.cs";
  deepStrictEqual(guard([...good, file(hosted, "added")]), []);
  const windowed = (text: string) => guardRepair(patch([...good, file(hosted, "added")], `diff --git a/${hosted} b/${hosted}\n--- /dev/null\n+++ b/${hosted}\n@@ -0,0 +1,3 @@\n${text.replace(/^/gm, "+")}\n`), [], "ability", folder);
  deepStrictEqual(windowed("namespace Parity.Hosted.Tests;\ninternal class Knob;\npublic sealed class TwistTests"), []);
  for (const text of ["namespace Parity.Tests;\nclass TwistTests", "namespace Parity.Hosted.Tests;\nclass KnobTests", "namespace Parity.Hosted.Tests;\nclass TwistTests\nclass KnobTests"]) match(windowed(text).join(), /its one test class is TwistTests/);
  for (const given of [
    file("workflow/goals/coverage.json"), file(".github/workflows/ci.yml"), file("workflow/tests/known-differences.test.ts"), file("workflow/tests/adapter.test.ts"), file("workflow/tests/app-names.test.ts"), file("workflow/tests/ability-growth.test.ts"), file("workflow/tests/self-repair.test.ts"),
    file("workflow/tests/tuning-publication.test.ts"), file("workflow/tests/fix-evidence.test.ts"), file("parity/tests/Parity.Hosted.Tests/KnownDifferencesTests.cs"), file(oldTest, "deleted"), file(schema, "deleted"), file("contracts/scripts/generate.mjs"),
    file("contracts/tests/round-trip.test.ts"), file("workflow/src/self/self-scope.ts"), file("package.json"), file("parity/inventory/scope.json"),
  ]) ok(guard([...good, given]).length > 0, given.path);
});

test("a test that is renamed, commented out, skipped, left early or asserts less is a weaker one, and an adjusted value is not", () => {
  const tools = `/// <summary>Assert.True(a);</summary>
public sealed class ActionTests
{
    [Fact]
    public void Refuses_a_twist()
    {
        Assert.Throws<CaseFileException>(() => Read("{ \\"type\\": \\"twist\\" } // no"));
        Assert.Equal(3, count);
    }

    [Theory]
    [InlineData("a", new[] { 1 })]
    [InlineData("b", null)]
    public async Task Reads(string name, int[]? values) => Assert.NotNull(await Read(name));
}
`;
  const weaker = (path: string, text: string, ...changes: readonly (readonly [string, string])[]) => weakenedTests(path, text, changes.reduce((sum, [from, to]) => {
    ok(sum.includes(from), from);
    return sum.replace(from, () => to);
  }, text)).join("\n");
  equal(weaker("A.cs", tools), "");
  equal(weaker("A.cs", tools, ["Assert.Equal(3, count)", "Assert.Equal(4, count)"], ["[Theory]", "[Fact]\n    public void New() => Assert.Null(x);\n\n    [Theory]"]), "");
  for (const [from, to, expected] of [
    ["Refuses_a_twist", "Takes_a_twist", /Refuses_a_twist/], ["    [Fact]", "    // [Fact]", /may not go/], ["    [Fact]", "    /* [Fact]", /may not go/], ["Assert.Equal(3, count);", "Assert.True(true);", /fewer/],
    ["Assert.Equal(3, count);", "// Assert.Equal(3, count);", /fewer/], ["Assert.Equal(3, count);", "if (a) Assert.Equal(3, count);", /condition/], ["Assert.Equal(3, count);", "return; Assert.Equal(3, count);", /return early/], ["[InlineData(\"b\", null)]", "", /Reads has fewer/],
    ["[Fact]", "[Fact(Skip = \"later\")]", /skipped/], ["    [Fact]", "#if LATER\n    [Fact]", /skipped/],
  ] as const) match(weaker("A.cs", tools, [from, to]), expected, to);
  const script = "test(\"reads\", async () => {\n  equal(read(), 1);\n  for (const path of paths) match(path, /\"\\/\\//);\n});\n";
  equal(weaker("a.ts", script, ["read(), 1", "read(), 2"]), "");
  for (const [from, to, expected] of [
    ["test(", "/* test(", /may not go/], ["\"reads\"", "\"writes\"", /may not go/], ["  equal(read(), 1);", "  // equal(read(), 1);", /fewer/], ["  equal(read(), 1);", "  return;\n  equal(read(), 1);", /return early/],
    ["equal(read(), 1)", "equal(1, 1)", /fewer/], ["  equal(read(), 1);", "  if (a) equal(read(), 1);", /condition/], ["  equal(read(), 1);", "  try { equal(read(), 1); } catch {}", /condition/], ["test(", "test.skip(", /may not go|skipped/], ["\"reads\",", "\"reads\", { skip: true },", /skipped/],
  ] as const) match(weaker("a.ts", script, [from, to]), expected, to);
  match(weaker("a.ts", `for (const name of ["a", "b"]) ${script}`, ['"a", "b"', '"a"']), /fewer rows/);
  const data = "[Theory]\n[MemberData(nameof(Rows))]\npublic void Reads(int a) => Assert.True(a > 0);\npublic static TheoryData<int> Rows => new() { 1, 2 };\n";
  equal(weaker("A.cs", data), "");
  match(weaker("A.cs", data, ["1, 2", "1"]), /fewer rows/);
});

test("the trial does not pass for an ability when the unchanged tool passes it too, and gets no lane of a paused loop", async () => {
  const folder = scratch("workflow-unchanged-");
  const loop = harness({ withoutTool: trialRun(folder, 3) });
  await loop.develop();
  match(loop.fake.calls.filter((call) => call.kind === "self-dev")[1]!.prompt, /also passes with the unchanged capture tool/);
  deepStrictEqual(loop.history(), [["ability-1", "gave_up"]]);
  const lanes = [{ name: "desktop", kind: "local" as const }];
  const paused = () => [...trialPauses(folder, lanes, () => undefined).paused()];
  deepStrictEqual(paused(), []);
  setPaused(folder, null, true, new Date());
  deepStrictEqual(paused(), ["desktop"]);
});

const devPrompts = (loop: ReturnType<typeof harness>) => loop.fake.calls.filter((call) => call.kind === "self-dev").map((call) => call.prompt);
const headOf = (loop: ReturnType<typeof harness>) => loop.plain("ls-remote", "origin", "refs/heads/loop-proposal/ability-1").split("\t")[0]!;

test("a proposal CI refuses is revised with what CI said, as a further commit of the same pull request", async () => {
  let refused = true;
  const log = "2026-12-25T13:37:45.6Z before\n2026-12-25T13:37:45.7Z   No tooltip showed.\n2026-12-25T13:37:45.8Z ##[error]Process completed with exit code 1.\nafter\n";
  const loop = harness({ gate: () => (refused ? "failed" : "passed"), log, rounds: [change, { [tool]: "class Twist { }\n" }] });
  await loop.develop();
  const first = headOf(loop);
  match(loop.why()!, /needs a revision for CI refused/);
  const result = await loop.develop();
  refused = false;
  const second = headOf(loop);
  deepStrictEqual([result.waitsFor, loop.history(), loop.pulls.length, loop.plain("rev-parse", `${second}^`)], [loop.pulls[0]!.url, [["ability-1", "proposed"]], 1, first], result.reason);
  equal(loop.plain("show", `${second}:${tool}`), "class Twist { }");
  equal(loop.git(["show", `${second}:${generated}`]), 'from { "twist": 1 }\n');
  const prompt = devPrompts(loop).at(-1)!;
  ok(prompt.includes("dotnet (failure):\nbefore\n  No tooltip showed.\n##[error]Process") && !prompt.includes("after\n"), prompt.slice(-600));
  match(loop.fake.calls.at(-1)!.prompt, /WHAT WAS SAID AGAINST IT[\s\S]+No tooltip showed[\s\S]+WHAT CHANGED SINCE[\s\S]+class Twist \{ \}/);
  ok(loop.pulls[0]!.body.includes(`- For CI refused ${first.slice(0, 7)}.`));
  deepStrictEqual([loop.why(), loop.calls.includes("pr merge")], [null, false]);
});

test("window tests of the change run on this machine before it is proposed, and a revision is told first how they end", async () => {
  const windowed = { ...change, [windowTest]: "namespace Parity.Hosted.Tests;\npublic sealed class TwistWindowTests { }\n" };
  const loop = harness({ gate: () => "failed", log: "No tooltip showed.\n##[error]1\n", rounds: [windowed, { [tool]: "class Twist { int a; }\n" }, { [tool]: "class Twist { int b; }\n" }], windows: ["A_twist: no knob", null] });
  await loop.develop();
  deepStrictEqual([loop.windows, loop.pulls.length], [[["TwistWindowTests"], ["TwistWindowTests"]], 1]);
  match(devPrompts(loop)[1]!, /window tests of the change fail on this machine:\nA_twist: no knob/);
  ok(loop.pulls[0]!.body.includes("The window tests it adds passed on that desktop, too."));
  await loop.develop();
  match(devPrompts(loop)[2]!, /No tooltip showed[\s\S]+run on this PC just now: each passes here/);
  equal(loop.windows.length, 4);
  const broken = harness({ gate: () => "failed", log: "x\n##[error]1\n", rounds: [windowed, { [tool]: "class Twist { int a; }\n" }] });
  await broken.develop();
  let runs = 0;
  const run = broken.dependencies.runWindowTests;
  await developAbility({ ...broken.dependencies, runWindowTests: async (request) => {
    if (runs++ === 0) throw new SetupError("the lane's lock cannot be read");
    return run(request);
  } }, { loopId: "loop-1", thread: "wf-1", isIdle: true });
  deepStrictEqual([readAbilities(broken.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome), devPrompts(broken).at(-1)!.includes("run on this PC just now")], [["pushed"], false]);
  const without = harness();
  await without.develop();
  deepStrictEqual([without.windows, without.pulls[0]!.body.includes("window tests")], [[], false]);
});

test("window tests that keep failing on this machine send a change back twice, and then CI settles it", async () => {
  const windowed = { ...change, [windowTest]: "namespace Parity.Hosted.Tests;\npublic sealed class TwistWindowTests { }\n" };
  const loop = harness({ rounds: [windowed, { [tool]: "class A { }\n" }, { [tool]: "class B { }\n" }], windows: ["A_twist: another window lay over it"] });
  await loop.develop();
  deepStrictEqual([loop.windows.length, loop.history()], [3, [["ability-1", "proposed"]]]);
  match(loop.pulls[0]!.body, /\*\*Window tests it adds failed on that desktop\*\*[\s\S]+failed on the loop's machine[\s\S]+A_twist/);
  ok(!loop.pulls[0]!.body.includes("another window lay"), "a message may hold the title of a person's window");
  const unbuilt = harness({ rounds: [windowed], windows: ["They do not build"], isUnbuilt: true });
  await unbuilt.develop();
  deepStrictEqual([unbuilt.windows.length, unbuilt.pulls.length], [6, 0]);
});

test("a revision goes on from what an earlier one left unpushed, and is told why", async () => {
  const loop = harness({ gate: () => "failed", log: "x\n##[error]1\n", rounds: [change, { [tool]: "class Kept { }\n" }], trials: [2, null, null, null, null, null, null, null, null, null, null, null, null, 2], trialOf: (round) => trial.replace('"type":"twist"', `"type":"twist","turn":${round}`) });
  await loop.develop();
  const first = headOf(loop);
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [{ authorAssociation: "OWNER", body: "Try a tree." }] };
  const result = await loop.develop();
  deepStrictEqual([readAbilities(loop.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome), headOf(loop), loop.why()], [["nothing"], first, null], result.reason);
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [...loop.pulls[0]!.comments!, { authorAssociation: "OWNER", body: "Go on." }] };
  await loop.develop();
  const second = headOf(loop);
  equal(loop.plain("rev-parse", `${second}^`), first);
  match(devPrompts(loop).at(-1)!, /Try a tree\.[\s\S]+Go on\.[\s\S]+what an earlier revision left open, whose work your folder holds: no change passed within 6 rounds[\s\S]+YOUR LAST TRIAL[\s\S]+"turn":7/);
  const review = loop.fake.calls.at(-1)!.prompt;
  ok(review.includes("Try a tree.") && !review.includes("whose work your folder holds"));
  equal(loop.plain("show", `${second}:${tool}`), "class Kept { }");
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [...loop.pulls[0]!.comments!, { authorAssociation: "OWNER", body: "More." }] };
  loop.pass(2 * 86_400_000);
  await loop.develop();
  ok(devPrompts(loop).at(-1)!.includes("More.") && !/whose work your folder holds|Try a tree\./.test(devPrompts(loop).at(-1)!), "a pushed revision leaves nothing");
});

test("each round knows what the pull request asks, what an earlier round left open, its size and its last trial", async () => {
  const long = `class Twist { }\n${"// more\n".repeat(3100)}`;
  const loop = harness({ gate: () => "passed", rounds: [change, { [tool]: "class A { }\n" }, { [tool]: long }, { [tool]: "class B { }\n" }, { [tool]: "class Twist { }\n" }], trials: [2, null, null, null, null, 2] });
  await loop.develop();
  match(devPrompts(loop)[0]!, /refused, and what is like\n[^\n]+import\.meta[\s\S]+ModuleInitializer/);
  ok(!devPrompts(loop)[0]!.includes("ITS SIZE") && !devPrompts(loop)[0]!.includes("YOUR LAST TRIAL") && !devPrompts(loop)[0]!.includes("It revises a change"));
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [{ authorAssociation: "OWNER", body: "Try a tree." }] };
  await loop.develop();
  const [first, second, third, fourth] = devPrompts(loop).slice(1);
  // The contract's generated code does not count.
  match(first!, /its open pull request[\s\S]+Try a tree\.[\s\S]+It revises a change[\s\S]+ITS SIZE: 5 of at most 3000 lines, [^\n]+ 2995 are left\.[\s\S]+YOUR LAST TRIAL[\s\S]+"twist"/);
  match(first!, /It revises a change[^\n]+whose own new tests now count as existing ones/);
  match(second!, /WHAT DID NOT PASS: its use in the real app [\s\S]+ALSO, unless you answered it since: its open pull request[\s\S]+Try a tree\./);
  equal(second!.split("Try a tree.").length, 2);
  match(third!, /WHAT DID NOT PASS: the rules [\s\S]+3105 lines changed[\s\S]+Try a tree\.[\s\S]+its use in the real app, in an earlier round:\n[^\n]+failed in the real app[\s\S]+ITS SIZE: 3105 of at most 3000 lines, [^\n]+ 105 have to go\. The largest files:\n- parity\/src\/Parity\.Capture\/Actions\/Twist\.cs: 3101/);
  // The next round kept the size, so nothing of it is open any more.
  ok(fourth!.includes("WHAT DID NOT PASS: its use in the real app") && !fourth!.includes("lines changed, more than"));
  equal(devPrompts(loop).length, 5);
  equal(loop.plain("show", `${headOf(loop)}:${tool}`), "class Twist { }");
});

test("a revision that was killed leaves its last round and what was open to the next one", async () => {
  const windowed = { ...change, [windowTest]: "namespace Parity.Hosted.Tests;\npublic sealed class TwistWindowTests { }\n" };
  const loop = harness({ gate: () => "failed", log: "x\n##[error]1\n", rounds: [windowed, { [tool]: "class Kept { }\n" }], windows: [null, null, "A_twist: no knob", null] });
  await loop.develop();
  const killed = new AbortController();
  let jobs = 0;
  const agents: AbilityDependencies["agents"] = () => ({ run: async (job) => {
    if (job.kind === "self-dev" && ++jobs === 2) killed.abort();
    if (killed.signal.aborted) throw new SetupError("killed");
    return loop.fake.run(job);
  } });
  await rejects(developAbility({ ...loop.dependencies, agents, signal: killed.signal }, { loopId: "loop-1", thread: "wf-1", isIdle: false, only: "beside" }), /killed/);
  await loop.develop();
  match(devPrompts(loop).at(-1)!, /whose work your folder holds: it was interrupted\nThis was open, and may be answered by now[\s\S]+A_twist: no knob/);
  deepStrictEqual(readAbilities(loop.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome), ["running", "pushed"]);
  equal(loop.plain("show", `${headOf(loop)}:${tool}`), "class Kept { }");
  ok(!loop.pulls[0]!.body.includes("no knob"));
});

test("generated contracts that differ in their line ends alone get git's", async () => {
  const loop = harness({ generated: 'from { "twist": 1 }\r\n' });
  await loop.develop();
  equal(loop.git(["show", `${headOf(loop)}:${generated}`]), 'from { "twist": 1 }\n');
});

test("a member's comment is answered once, a stranger's never, and a proposal somebody else changed is left alone", async () => {
  const loop = harness({ gate: () => "passed", rounds: [change, { [tool]: "class Twist { }\n" }] });
  await loop.develop();
  equal(loop.why(), null);
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [{ authorAssociation: "NONE", body: "stranger" }] };
  equal(loop.why(), null);
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [{ authorAssociation: "NONE", body: "stranger" }, { authorAssociation: "OWNER", body: "Try a tree, too." }] };
  match(loop.why()!, /a reviewer's comment/);
  await loop.develop({ isIdle: true });
  const prompt = devPrompts(loop).at(-1)!;
  ok(prompt.includes("Try a tree, too.") && !prompt.includes("stranger"));
  equal(loop.why(), null);
  loop.plain("fetch", "-q", "origin", "loop-proposal/ability-1");
  const theirs = loop.plain("commit-tree", "FETCH_HEAD^{tree}", "-p", "FETCH_HEAD", "-m", "Theirs");
  loop.plain("push", "-q", "origin", `${theirs}:refs/heads/loop-proposal/ability-1`);
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [...loop.pulls[0]!.comments!, { authorAssociation: "OWNER", body: "Another." }] };
  equal(loop.why(), null);
});

test("a revision may not take a test of the proposal away, one without a change leaves it as it is, and one that was not pushed is pushed later", async () => {
  const cases = { ...change, "workflow/tests/twist.test.ts": 'test("a", () => {\n  equal(a, 1);\n});\ntest("b", () => {\n  equal(b, 1);\n});\n' };
  const weaker = harness({ gate: () => "failed", rounds: [cases, { "workflow/tests/twist.test.ts": 'test("a", () => {\n  equal(a, 1);\n});\n' }, {}, cases] });
  await weaker.develop();
  const before = headOf(weaker);
  await weaker.develop();
  match(devPrompts(weaker)[2]!, /may not go or change its name: "b"/);
  deepStrictEqual([headOf(weaker), readAbilities(weaker.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome), weaker.why()], [before, ["nothing"], null]);

  const loop = harness({ gate: () => "failed", rounds: [change, { [tool]: "class Twist { }\n" }] });
  await loop.develop();
  const { host } = loop.dependencies;
  const down = await developAbility({ ...loop.dependencies, host: { ...host, push: () => { throw new SetupError("git push failed"); } } }, { loopId: "loop-1", thread: "wf-1", isIdle: true });
  deepStrictEqual([down.isUnknown, readAbilities(loop.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome)], [true, ["blocked"]]);
  const jobs = loop.fake.calls.length;
  match(loop.why()!, /a push that is still to be made/);
  await loop.develop();
  deepStrictEqual([loop.fake.calls.length, loop.plain("log", "-1", "--format=%s", (loop.plain("fetch", "-q", "origin", "loop-proposal/ability-1"), "FETCH_HEAD"))], [jobs, "Revise: Twist knobs"]);
});

test("the highest weekly use of the subscription decides, and an unknown one keeps the limit", () => {
  const limit = (kind: string, percent: unknown) => ({ kind, percent, resets_at: "2026-12-27T01:50:00+00:00", severity: "normal" });
  const report = (...limits: unknown[]) => `{"type":"system"}\nnoise\n${JSON.stringify({ type: "assistant", usage_report: { rate_limits: { limits } } })}\n{"type":"result"}\n`;
  const whole = [limit("session", 99), limit("weekly_all", 1)];
  deepStrictEqual([
    report(...whole), report(...whole, limit("weekly_scoped", 61)), report(limit("session", null), limit("weekly_all", 2)), report(limit("session", 6)), report(limit("weekly_all", 1), limit("weekly_scoped", null)), report(),
    `${JSON.stringify({ type: "assistant", usage_report: { rate_limits: null } })}\n`, "{", "",
  ].map(weeklyUse), [1, 61, 2, null, null, null, null, null, null]);
  const lines: string[] = [];
  let clock = 0;
  const uses = [0, 60, 61, null];
  let asked = 0;
  const isLittle = littleRoom(() => uses[asked++]!, () => new Date(clock), (line) => lines.push(line));
  const hours = uses.map(() => {
    const answers = [isLittle(), (clock += 59 * 60_000, isLittle())];
    clock += 60_000;
    return answers;
  });
  // Asked once an hour, however often the loop looks.
  deepStrictEqual([hours, asked], [[[false, false], [false, false], [true, true], [true, true]], 4]);
  match(lines[0]!, /^0% .* do not apply/);
  match(lines[3]!, /could not be read, so .* apply/);
  // A key would answer for another account than the one the jobs use.
  const seen: NodeJS.ProcessEnv[] = [];
  const run = (status: number | null, stdout: string | null) => ((_: string, __: string[], options: { env: NodeJS.ProcessEnv }) => (seen.push(options.env), { status, stdout })) as unknown as typeof spawnSync;
  const environment = { PATH: "", ANTHROPIC_API_KEY: "k" };
  deepStrictEqual([subscriptionUse("claude", environment, run(0, report(...whole))), subscriptionUse("claude", environment, run(1, report(...whole))), subscriptionUse("claude", environment, run(null, null))], [1, null, null]);
  deepStrictEqual(seen.map((env) => env["ANTHROPIC_API_KEY"]), [undefined, undefined, undefined]);
});

test("revisions are limited by day, and for CI alone until a member says something", () => {
  const now = new Date("2026-12-24T10:00:00Z");
  const revision = (commit: string, startedUtc: string, remarks: string[] = []) => ({ commit, remarks, startedUtc, made: commit, outcome: "pushed" as const, reason: null });
  const old = "2026-12-20T10:00:00Z";
  const ability = (revisions: Ability["revisions"]): Ability => ({
    abilityId: "ability-1", loopId: "l", thread: "wf-1", signature: "s", startedUtc: old, endedUtc: null, title: "T", outcome: "proposed", reason: null, pullRequest: "u", commit: "head", revisions,
  });
  const pull = { number: 1, url: "u", state: "OPEN" as const, branch: "b", headCommit: "head", base: "main", body: "", mergeable: "MERGEABLE" as const };
  const due = (revisions: Ability["revisions"], remarks: string[] = [], gate: GateState = "failed", isLimited = () => true) => objectionTo({ remarks: () => remarks.map((id) => ({ id, body: id })), gate: () => gate, failures: () => "" }, ability(revisions), pull, now, isLimited) !== null;
  deepStrictEqual([due([]), due([], [], "pending"), due([], ["x"], "pending"), due([], [], "passed")], [true, false, false, false]);
  const four = ["a", "b", "c", "d"].map((commit) => revision(commit, old));
  deepStrictEqual([due(four.slice(1)), due(four), due(four, ["x"]), due([...four, revision("e", old, ["x"])], ["x"]), due([...four, revision("e", old, ["x"]), ...four], ["x"]), due([revision("e", old, ["x"])], ["y"], "passed")], [true, false, true, true, false, true]);
  const today = ["a", "b", "c"].map((commit) => revision(commit, "2026-12-24T09:00:00Z"));
  let asked = 0;
  const hasRoom = () => (asked++, false);
  deepStrictEqual([due(today, ["x"]), due(today, ["x"], "failed", hasRoom), asked], [false, true, 1]);
  // Nothing to answer, or a day with fewer: the subscription is not asked.
  deepStrictEqual([due(today, [], "passed", hasRoom), due(today.slice(1), ["x"], "failed", hasRoom), asked], [false, true, 1]);
  // What the machine ends again and again for the same commit rests until the next day, whatever room there is.
  const blocked = (commit: string, startedUtc = "2026-12-24T09:00:00Z") => ({ ...revision(commit, startedUtc), made: null, outcome: "blocked" as const });
  deepStrictEqual([Array(3).fill(blocked("head")), Array(3).fill(blocked("head", old)), Array(3).fill(blocked("a")), [blocked("head"), blocked("head")]].map((past) => due(past, ["x"], "failed", hasRoom)), [false, true, true, true]);
  equal(failureText("one\n##[error]two\n##[error]three\nafter"), "one\n##[error]two\n##[error]three");
  equal(failureText("one\ntwo"), "one\ntwo");
  equal(failureText("\u001b[31;1mred\u001b[0m\u001b[K \u001b[?25lplain"), "red plain");
});

test("a log with colours is read, also by a gh that knows no flag for them, and another failure of gh is one", () => {
  const calls: (readonly string[])[] = [];
  const host = (refusal: string) => gitHubHost(() => "origin", (args) => {
    if (args[0] === "repo") return JSON.stringify({ nameWithOwner: "o/r", defaultBranchRef: { name: "main" } });
    if (!args[1]!.endsWith("/logs")) return JSON.stringify({ check_runs: [{ id: 7, name: "dotnet", status: "completed", conclusion: "failure", app: { slug: "github-actions" } }] });
    calls.push(args.slice(2));
    if (args.includes("--allow-escape-sequences") && refusal !== "") throw new SetupError(refusal);
    return "\u001b[31mNo tooltip\u001b[0m\n##[error]Failed";
  });
  const said = "dotnet (failure):\nNo tooltip\n##[error]Failed";
  equal(host("").failures("c"), said);
  equal(host("gh api failed: unknown flag: --allow-escape-sequences").failures("c"), said);
  deepStrictEqual(calls, [["--allow-escape-sequences"], ["--allow-escape-sequences"], []]);
  throws(() => host("gh api failed: HTTP 410").failures("c"), /HTTP 410/);
});

test("a job or a machine that fails uses up no comment and ends no waiting loop, and a person's push after it is left alone", async () => {
  const loop = harness({ gate: () => "passed", rounds: [change, { [tool]: "class Twist { }\n" }] });
  await loop.develop();
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [{ authorAssociation: "OWNER", body: "Try a tree, too." }] };
  const failing = { ...loop.dependencies, check: async () => { throw Object.assign(new Error("EBUSY"), { code: "EBUSY" }); } };
  const result = await developAbility(failing, { loopId: "loop-1", thread: "wf-1", isIdle: true });
  deepStrictEqual([result.waitsFor, readAbilities(loop.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome)], [loop.pulls[0]!.url, ["blocked"]]);
  match(loop.why()!, /a reviewer's comment/);
  const quiet = { ...loop.dependencies, check: async () => { throw new SetupError("dotnet could not be started"); } };
  await developAbility(quiet, { loopId: "loop-1", thread: "wf-1", isIdle: true });
  match(loop.why()!, /a reviewer's comment/);
  loop.plain("fetch", "-q", "origin", "loop-proposal/ability-1");
  loop.plain("push", "-q", "origin", `${loop.plain("commit-tree", "FETCH_HEAD^{tree}", "-p", "FETCH_HEAD", "-m", "Theirs")}:refs/heads/loop-proposal/ability-1`);
  equal(loop.why(), null);
});

test("beside a thread an ability is built without touching the checkout, and a merged or newer program waits until the thread ended", async () => {
  const loop = harness();
  // What a thread stages meanwhile is no obstacle, and stays.
  writeFileSync(join(loop.folder, "staged.txt"), "a thread's\n");
  loop.plain("add", "staged.txt");
  const state = () => [loop.plain("rev-parse", "HEAD"), loop.plain("status", "--porcelain")];
  const before = state();
  const { waitsFor } = await loop.develop({ only: "beside" });
  deepStrictEqual([waitsFor, loop.history(), state()], [loop.pulls[0]!.url, [["ability-1", "proposed"]], before]);
  loop.plain("reset", "-q", "staged.txt");
  loop.pulls[0] = { ...loop.pulls[0]!, state: "MERGED" };
  loop.plain("fetch", "-q", "origin", "loop-proposal/ability-1");
  loop.plain("push", "-q", "origin", `FETCH_HEAD:${loop.dependencies.host.defaultBranch()}`);
  equal(abilityWork(loop.dependencies.host, loop.dependencies.selfFolder, loop.dependencies.threadFolder("wf-1"), "wf-1", loop.dependencies.now(), () => false, true), null);
  const later = await loop.develop({ only: "beside" });
  deepStrictEqual([later.goOn, later.awaitsProgram, loop.history(), existsSync(join(loop.folder, tool))], [false, true, [["ability-1", "proposed"]], false]);
  const taken = await loop.develop({ only: "takeIn" });
  deepStrictEqual([taken.goOn, loop.history(), existsSync(join(loop.folder, tool))], [true, [["ability-1", "merged"]], true]);
});

test("after an earlier loop's thread an open proposal is revised, and no new ability starts from its coverage", async () => {
  const loop = harness({ gate: () => "passed", rounds: [change, { [tool]: "class Twist { int turns; }\n" }] });
  const work = () => abilityWork(loop.dependencies.host, loop.dependencies.selfFolder, null, "wf-1", loop.dependencies.now(), () => false, true);
  equal(work(), null);
  match((await loop.develop({ only: "beside", isEarlier: true })).reason, /has not measured its coverage yet/);
  deepStrictEqual([loop.history(), loop.fake.calls.length], [[], 0]);
  await loop.develop();
  loop.pulls[0] = { ...loop.pulls[0]!, comments: [{ authorAssociation: "OWNER", body: "Count the turns." }] };
  match(work()!, /a reviewer's comment/);
  await loop.develop({ only: "beside", isEarlier: true });
  deepStrictEqual(readAbilities(loop.dependencies.selfFolder)[0]!.revisions!.map((item) => item.outcome), ["pushed"]);
});

test("what runs beside a thread is not taken for interrupted, and a killed one is", async () => {
  const loop = harness();
  recordAbility(loop.dependencies.selfFolder, { abilityId: "ability-0", loopId: "loop-1", thread: "wf-0", signature: "s", startedUtc: "2026-12-24T09:00:00Z", endedUtc: null, title: "Turn", outcome: "running", reason: null, pullRequest: null, commit: null });
  equal((await loop.develop({ only: "takeIn" })).goOn, false);
  deepStrictEqual(loop.history(), [["ability-0", "running"]]);
  await loop.develop({ only: "beside" });
  deepStrictEqual(loop.history(), [["ability-0", "blocked"], ["ability-1", "proposed"]]);
});

test("an ability brings its text for the specs, which OpenSpec accepts, in an open change of its own", async () => {
  const loop = harness({
    rounds: [{ ...change, "openspec/specs/other/spec.md": "mine\n" }, change], specs: ["", "", specText.replace("ADDED", "MODIFIED"), specText],
    openSpec: processOpenSpecCli(harnessRoot),
  });
  const result = await loop.develop();
  deepStrictEqual(loop.history(), [["ability-1", "proposed"]], result.reason);
  const prompts = devPrompts(loop);
  equal(prompts.length, 4);
  ok(prompts[0]!.includes("openspec/changes/ability-twist-knobs-bility-1/specs/<capability>/spec.md"));
  match(prompts[1]!, /openspec\/specs\/other\/spec\.md is out of the loop's reach/);
  match(prompts[2]!, /The change has no text for the specs/);
  match(prompts[3]!, /OpenSpec refuses the text for the specs:[\s\S]*twisting/);
  equal(loop.fake.calls.filter((call) => call.kind === "self-review").length, 1, "what OpenSpec refuses costs no review");
  const head = headOf(loop);
  const folder = "openspec/changes/ability-twist-knobs-bility-1";
  const files = loop.plain("diff", "--name-only", "origin/main", head, "--", "openspec").split("\n");
  deepStrictEqual(files, [".openspec.yaml", "design.md", "proposal.md", "specs/twisting/spec.md", "tasks.md", "verification.md"].map((name) => `${folder}/${name}`));
  match(loop.plain("show", `${head}:${folder}/proposal.md`), /^# Twist knobs\n\nOrigin: evolution\n[\s\S]+- `twisting`: see/);
  ok(!loop.plain("show", `${head}:${folder}/.openspec.yaml`).includes("skip_specs"));
  // What CI's job `proposal` asks of the pushed commit.
  const layout = scratch("workflow-ability-ci-");
  const patch = commitPatch(loop.dependencies.worktrees, loop.plain("rev-parse", "origin/main"), head, layout);
  deepStrictEqual(guardRepair(patch, [], "ability", layout), []);
  equal(sizeOf(patch, "ability").largest.some(({ path }) => path.startsWith("openspec/")), false);
});

test("an existing OpenSpec change, the specs and a second change stay out of reach", () => {
  const file = (path: string, kind: "added" | "modified" = "added") => ({ path, change: kind, added: 1, removed: 0, binary: false });
  const guard = (...files: readonly ReturnType<typeof file>[]) => guardRepair({ files: [file("workflow/tests/x.test.ts"), file("workflow/src/evals/grader.ts", "modified"), ...files], others: [], text: "" } as unknown as Patch, [], "proposal");
  const own = "openspec/changes/proposal-x-1/";
  deepStrictEqual(guard(file(`${own}proposal.md`), file(`${own}specs/a/spec.md`)), []);
  for (const wrong of [file(`${own}proposal.md`, "modified"), file("openspec/specs/a/spec.md"), file("openspec/config.yaml", "modified"), file("openspec/changes/archive/2026-01-02-x/proposal.md"), file("openspec/changes/other/proposal.md"), file(`${own}run.mjs`)]) {
    equal(guard(wrong).length, 1, wrong.path);
  }
  deepStrictEqual(guard(file(`${own}proposal.md`), file("openspec/changes/ability-y-2/proposal.md")), ["it holds more than one OpenSpec change"]);
});

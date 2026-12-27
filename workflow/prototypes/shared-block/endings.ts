/**
 * Runs the endings of the develop and review rounds that the tests leave out, in both loops, and
 * writes how each ended to the file JOBS_FILE names, beside its jobs (see record-jobs.ts). The two
 * setups are copies of those in repair-service.test.ts and goal-graph.test.ts.
 */
import { equal } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { QuotaWaiter } from "../../src/diagnosis/quota-waiter.js";
import type { CoverageGoal } from "../../src/coverage/coverage-goal.js";
import type { CoverageOutcome } from "../../src/coverage/coverage-report.js";
import { GitCommandError, processBranchGit, type BranchGit } from "../../src/git/branch-git.js";
import { Worktrees } from "../../src/git/worktrees.js";
import type { GoalDocument } from "../../src/goal/goal-report.js";
import { createScratchFolder } from "../../src/host/scratch-folder.js";
import type { GoalOptions } from "../../src/options/run-options.js";
import type { ClusterRepair } from "../../src/repair/cluster-repair.js";
import { RepairService, type RepairInput } from "../../src/repair/repair-service.js";
import { repository } from "../../tests/diagnosis-fixtures.js";
import {
  challengeAnswer, diagnosisHarness, FakeAgents, hypothesisAnswer, twoClusters, type HarnessOptions, type JobCall, type Reply,
} from "../../tests/diagnosis-harness.js";
import { changed, FakeGoalHost, goalOptions, goalReply, revise, type GoalReplies, type GoalScript } from "../../tests/goal-fixtures.js";
import { FakeRepairHost, patchedReply, repairedSource, type BuildBehaviour, type CheckBehaviour } from "../../tests/repair-fixtures.js";
import { FakeWideningHost, type WideningScript } from "../../tests/widening-fixtures.js";
import { steady } from "./record-jobs.js";

const cluster = "d-0000000000000100";

/** The fixture repository's git and worktrees. */
function gitOf(repository: string, refuseRemoval = false) {
  const plain = processBranchGit(repository);
  const git: BranchGit = refuseRemoval ? (args, options) => {
    if (args[0] === "worktree" && args[1] === "remove") throw new GitCommandError("git worktree remove failed: a process holds the folder", 128, "", "a process holds the folder");
    return plain(args, options);
  } : plain;
  return { git, worktrees: new Worktrees(git, repository) };
}

/** The fix loop's setup. */
type Setup = {
  readonly reply?: (call: JobCall, attempt: number) => Reply;
  readonly build?: BuildBehaviour;
  readonly check?: CheckBehaviour;
  readonly deadlineMinutes?: number;
  /** The service's clock; by default the real one. */
  readonly now?: () => Date;
  /** The discrepancies diagnosed; by default the first cluster's only. */
  readonly spots?: typeof twoClusters;
  /** Git refuses to remove any worktree, as it does for one a process holds. */
  readonly refuseWorktreeRemoval?: boolean;
  /** The reviewer's replies; an approval by default. */
  readonly review?: (call: JobCall, attempt: number) => Reply;
  /** The review rounds of the thread's repair settings; none by default. */
  readonly reviewRounds?: number;
};

/** A thread whose diagnosis confirmed one cluster, and a repair service over it with fake agents and a fake host. */
async function diagnosed(setup: Setup = {}) {
  let repairReply = setup.reply ?? patchedReply({ "Chummer/frmCreate.cs": repairedSource });
  const review = setup.review ?? (() => ({ answer: { verdict: "approve", findings: [], summary: "Sound." } }));
  const agents = new FakeAgents((call, attempt) => (call.kind === "repair" ? repairReply(call, attempt) : call.kind === "review" ? review(call, attempt)
    : { answer: call.kind === "hypothesis" ? hypothesisAnswer() : challengeAnswer() }));
  const harness = diagnosisHarness({ spots: setup.spots ?? [twoClusters[0]!], agents });
  equal(await harness.start(), 1);
  const threadId = harness.threadId();
  const state = await harness.state(threadId);
  equal(state.diagnosisCheck?.clusters[cluster]?.outcome, "confirmed");
  const host = new FakeRepairHost(harness.root, setup.build ?? 0, setup.check ?? {});
  const lines: string[] = [];
  const sleeps: number[] = [];
  const threadFolder = (id: string) => join(harness.root, "threads", id);
  const service = new RepairService({
    threadFolder, agents: () => agents, quota: new QuotaWaiter("process-1", async (milliseconds) => {
      sleeps.push(milliseconds);
    }), build: host.build, narrowCheck: host.narrowCheck,
    createScratchFolder, ...gitOf(harness.sourceRepository, setup.refuseWorktreeRemoval === true), now: setup.now ?? (() => new Date()), log: (line) => lines.push(line),
  });
  const repairs = service.prepare(threadId, state.clusters, state.diagnosisCheck);
  const input = (repair: ClusterRepair, overrides: Partial<RepairInput> = {}): RepairInput => ({
    threadId, options: { ...state.options, repair: { deadlineMinutes: 60, ...(setup.reviewRounds === undefined ? {} : { reviewRounds: setup.reviewRounds }) } }, repair, diagnosis: state.clusters[repair.clusterId]!,
    check: state.diagnosisCheck!, spentMs: state.agentMilliseconds, ...overrides,
  });
  return {
    harness, agents, host, service, lines, sleeps, repairs, input, threadId, store: harness.store as BaseStore, folder: threadFolder(threadId),
    setReply: (reply: (call: JobCall, attempt: number) => Reply) => {
      repairReply = reply;
    },
  };
}

function git(root: string, ...args: string[]): string {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

type Scenario = {
  readonly replies?: GoalReplies;
  readonly script?: GoalScript;
  readonly widening?: WideningScript;
  readonly options?: Partial<GoalOptions>;
  readonly harness?: Partial<HarnessOptions>;
  /** The coverage goal the goal waits for, and whether the cases meet it. */
  readonly coverage?: { readonly goal: CoverageGoal; readonly outcome: CoverageOutcome };
};

/**
 * A thread with a goal whose only cluster its retake dropped, over a repository without
 * uncommitted changes.
 */
function goalHarness(scenario: Scenario = {}) {
  const sources = repository();
  git(sources, "add", "-A");
  git(sources, "commit", "-q", "-m", "clean");
  const agents = new FakeAgents(goalReply(scenario.replies));
  const run = diagnosisHarness({
    spots: twoClusters.slice(0, 1),
    retakeDrops: ["d-0000000000000100"],
    repository: sources,
    agents,
    repair: { deadlineMinutes: 60, host: (root) => new FakeRepairHost(root) },
    widening: { host: (root, names) => new FakeWideningHost(root, names, scenario.widening) },
    goal: {
      options: {
        ...goalOptions,
        ...scenario.options,
        ...(scenario.coverage === undefined ? {} : { coverage: scenario.coverage.goal }),
      },
      ...(scenario.coverage === undefined
        ? {}
        : { coverage: { measure: async () => scenario.coverage!.outcome } }),
      host: (widening, folder) => new FakeGoalHost(widening, folder, scenario.script),
    },
    ...scenario.harness,
  });
  const document = (name: string) =>
    JSON.parse(readFileSync(join(run.root, "threads", run.threadId(), name), "utf8")) as unknown;
  return {
    ...run,
    sources,
    kinds: () => agents.calls.map((call) => call.kind),
    goal: () => document("goal.json") as GoalDocument,
    document,
    head: () => git(sources, "rev-parse", "HEAD").trim(),
  };
}


const write = (scenario: string, result: object) =>
  appendFileSync(process.env["JOBS_FILE"]!, `${steady(JSON.stringify({ scenario, ...result }))}\n`);

const limit: Reply = { failure: { kind: "quota_exhausted", message: "limit reached" } };
const broken: Reply = { failure: { kind: "invalid_output", message: "no JSON" } };
const late: Reply = { failure: { kind: "timeout", message: "90 minutes are over" } };
const again: Reply = { answer: revise("Keep it private.", "Name it better.") };
const good: Reply = { answer: { verdict: "approve", summary: "Sound.", findings: [] } };
/** The n-th answer of a list, and its last one for every later call. */
const at = <T>(list: readonly T[], n: number) => list[Math.min(n, list.length) - 1]!;

type Write = (call: JobCall, n: number) => Reply;
const patch: Write = (call, n) =>
  patchedReply({ "Chummer/frmCreate.cs": `${repairedSource} // ${n}` })(call);
const long: Write = (call) =>
  patchedReply({ "Chummer/frmCreate.cs": "// a long line of a long change\n".repeat(3000) })(call);
const declines: Reply = {
  answer: { outcome: "no_patch", reason: "It is right.", summary: "Kept.", files: [] },
};

type Fix = {
  readonly write?: readonly (Write | Reply)[];
  readonly review?: readonly Reply[];
  readonly rounds?: number;
  readonly spentMinutes?: number;
  /** The deadline passes once this many jobs of the attempt ran. */
  readonly lateAfter?: number;
};

const fixes: Readonly<Record<string, Fix>> = {
  "approved at once": { review: [good] },
  "no review": { rounds: 0 },
  "every review asks": { review: [again] },
  "one review allowed": { review: [again], rounds: 1 },
  "approved third": { review: [again, again, good] },
  "limit at first job": { write: [limit] },
  "limit at review 1": { review: [limit] },
  "limit at review 2": { review: [again, limit] },
  "limit at revision 1": { write: [patch, limit], review: [again] },
  "first job fails": { write: [broken] },
  "first job times out": { write: [late] },
  "first job declines": { write: [declines] },
  "revision fails": { write: [patch, broken], review: [again] },
  "revision times out": { write: [patch, patch, late], review: [again] },
  "revision 2 declines": { write: [patch, patch, declines], review: [again] },
  "review 2 fails": { review: [again, broken] },
  "long change": { write: [long], review: [again, good] },
  "budget ends before review 1": { spentMinutes: 1 / 120 },
  "budget ends before revision 1": { spentMinutes: 1 / 40, review: [again] },
  "deadline ends before review 1": { lateAfter: 1 },
  "deadline ends before revision 1": { lateAfter: 2, review: [again] },
};

async function runFix(name: string, fix: Fix): Promise<void> {
  let ran = 0;
  const count = (reply: Reply): Reply => {
    ran++;
    return reply;
  };
  const setup = await diagnosed({
    reviewRounds: fix.rounds ?? 3,
    now: () => new Date(Date.UTC(2026, 9, 1) + (ran >= (fix.lateAfter ?? Infinity) ? 7_200_000 : 0)),
    reply: (call, n) => {
      const reply = at(fix.write ?? [patch], n);
      return count(typeof reply === "function" ? reply(call, n) : reply);
    },
    review: (_call, n) => count(at(fix.review ?? [good], n)),
  });
  const input = setup.input(setup.repairs[cluster]!);
  const budget = input.options.agents.runBudgetMinutes;
  const spentMs = fix.spentMinutes === undefined ? input.spentMs : (budget - fix.spentMinutes) * 60_000;
  const step = await setup.service.repair({ ...input, spentMs }, setup.store);
  const folder = step.update.attempt?.folder;
  const document = folder === undefined ? null : JSON.parse(readFileSync(join(folder, "attempt.json"), "utf8"));
  write(`fix: ${name}`, { step, document, lines: setup.lines, built: setup.host.builtSources });
}

const model = (n: number) => ({
  "Core/XmlManager.cs": `class Manager { /* netstandard ${n} */ }\r\n`,
});
const change: Write = (call, n) => changed(model(n))(call);
const same: Write = (call) => changed({}, "It is right as it is.")(call);
const longChange: Write = (call) =>
  changed({ "Core/XmlManager.cs": "// netstandard, a long change\r\n".repeat(2800) })(call);
const stuck: Reply = { answer: { outcome: "stuck", reason: "It needs the UI.", summary: "" } };
const leaves = (reply: Reply): Write => (call, n) => {
  changed({ "Core/XmlManager.cs": `class Manager { /* half ${n} */ }\r\n` })(call);
  return reply;
};

type Goal = {
  readonly write?: readonly (Write | Reply)[];
  readonly review?: readonly Reply[];
  readonly options?: Partial<GoalOptions>;
  /** The builds that fail, by number. */
  readonly fails?: readonly number[];
};

const goals: Readonly<Record<string, Goal>> = {
  "approved at once": {},
  "every review asks": { review: [again], options: { rounds: 6, reviewRounds: 3 } },
  "rounds end before the reviews": { review: [again], options: { rounds: 1, reviewRounds: 3 } },
  "approved second": { review: [again, good] },
  "review fails once": { review: [broken, good] },
  "review fails twice": { review: [broken] },
  "limit at review 1": { review: [limit, good] },
  "limit at review 2": { review: [again, limit, good] },
  "limit at round 1 without work": { write: [limit, change] },
  "limit at round 2 with work": { write: [change, leaves(limit), change], review: [again, good] },
  "changes nothing": { write: [same] },
  "keeps the change against a review": { write: [change, same], review: [again, good] },
  "keeps the change against a build": { write: [change, same], fails: [1] },
  "keeps the change after a stopped job": { write: [leaves(late), same, change] },
  "stuck at once": { write: [stuck] },
  "stuck in round 2": { write: [change, stuck], review: [again] },
  "stopped twice": { write: [late, leaves(late), change] },
  "stopped until the rounds end": { write: [leaves(late)] },
  "stopped after a review": { write: [change, leaves(broken), change], review: [again, good] },
  "build fails, then review asks": { fails: [1], review: [again, good] },
  "no time for the review": { options: { stepMinutes: 2.5 / 60 } },
  "no time for round 2": { options: { stepMinutes: 3.5 / 60 }, review: [again] },
  "long change": { write: [longChange] },
};

async function runGoal(name: string, goal: Goal): Promise<void> {
  let builds = 0;
  const run = goalHarness({
    replies: {
      "goal-dev": (call, n) => {
        const reply = at(goal.write ?? [change], n);
        return typeof reply === "function" ? reply(call, n) : reply;
      },
      "goal-review": (_call, n) => at(goal.review ?? [good], n),
    },
    options: { rounds: 4, ...goal.options },
    widening: {
      build: ({ label }) =>
        label === "goal goal-1 build" && goal.fails?.includes(++builds) === true ? 1 : 0,
    },
  });
  const status = await run.start();
  write(`goal: ${name}`, { status, kinds: run.kinds(), document: run.goal(), lines: run.lines, sleeps: run.sleeps });
}

const part = process.argv[2];
const runs = [
  ...Object.entries(fixes).map(([name, fix]) => () => runFix(name, fix)),
  ...Object.entries(goals).map(([name, goal]) => () => runGoal(name, goal)),
].filter((_, index) => part === undefined || index % 3 === Number(part));
for (const run of runs) await run();

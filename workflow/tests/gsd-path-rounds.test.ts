import { deepEqual, equal, match, notEqual, rejects } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { InMemoryStore, MemorySaver } from "@langchain/langgraph";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import type { TaskRequest } from "../src/engine/task-desk.js";
import { taskBuilder, type Wave } from "../src/engine/task-work.js";
import { processBranchGit } from "../src/git/branch-git.js";
import { Worktrees } from "../src/git/worktrees.js";
import { GoalService, type GoalDependencies } from "../src/goal/goal-service.js";
import type { GoalState } from "../src/goal/goal-state.js";
import { assessReport } from "../src/goal/model-assessment.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import type { RunOptions } from "../src/options/run-options.js";
import { fixtureAgents } from "./agent-fixtures.js";
import { repository, scratch } from "./diagnosis-fixtures.js";
import { FakeAgents } from "./diagnosis-harness.js";
import {
  changed,
  FakeGoalHost,
  fixtureGoal,
  goalOptions,
  goalPlan,
  goalReply,
  revise,
  type GoalReplies,
} from "./goal-fixtures.js";
import { FakeWideningHost } from "./widening-fixtures.js";

const good = "class Manager { /* netstandard */ }\r\n";
const file = "Core/XmlManager.cs";

/** The rounds of a wave's tasks over a scratch repository, with scripted agents and host. */
async function wave(replies: GoalReplies = {}) {
  const sources = repository();
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", sources, ...args], { encoding: "utf8" }).trim();
  git("add", "-A");
  git("commit", "-q", "-m", "clean");
  const root = scratch("engine-tasks-");
  const agents = new FakeAgents(goalReply(replies));
  const lines: string[] = [];
  const log = (line: string) => void lines.push(line);
  const branchGit = processBranchGit(sources);
  const worktrees = new Worktrees(branchGit, sources);
  const host = new FakeGoalHost(new FakeWideningHost(root, () => []), sources);
  const waits: number[] = [];
  const quota = new QuotaWaiter("test", async (time) => void waits.push(time), log);
  const goal = new GoalService({
    repositoryRoot: sources,
    threadFolder: () => join(root, "thread"),
    host,
    git: branchGit,
    worktrees,
    quota,
    agents: () => agents,
    reviewRules: () => [],
    guarded: () => [],
    brokenWays: () => [],
    allCases: () => [],
    createScratchFolder,
    now: () => new Date("2026-12-27T12:00:00Z"),
    log,
  } as Partial<GoalDependencies> as GoalDependencies);
  const start = git("rev-parse", "HEAD");
  const output = join(root, "model.json");
  const report = await host.closure({ label: "before", app: "", goal: fixtureGoal, output });
  if (typeof report === "string") throw new Error(report);
  const assessment = assessReport(fixtureGoal, start, report, output);
  const shared = {
    threadId: "wf-1",
    options: {
      goal: goalOptions,
      agents: resolveAgentSettings(fixtureAgents),
      caseFile: "cases.json",
    } as Partial<RunOptions> as RunOptions,
    fingerprints: {},
    accepted: {},
    widenings: {},
    goal: {
      goal: fixtureGoal, status: "working", reason: null, next: "assess", waiting: null,
      spentMs: 0, assessment, first: assessment, audit: null, auditRecords: [], step: null,
      steps: [], testBaseline: {}, savesBaseline: null,
    } satisfies GoalState,
    sizeLimit: 400,
    planOf: () => goalPlan(),
    folderOf: (task: string) => join(root, "tasks", task),
  } as unknown as Wave;
  const checkpointer = new MemorySaver();
  const store = new InMemoryStore();
  let folders = 0;
  /** A new worktree of the engine for the task, on the branch's newest commit. */
  const request = (): TaskRequest => {
    const folder = join(root, `isolate-${++folders}`);
    git("worktree", "add", "-q", "--detach", folder);
    return { task: "T001", file: "T001.md", folder, base: git("rev-parse", "HEAD") };
  };
  const commit = (path: string, text: string) => {
    mkdirSync(join(sources, path, ".."), { recursive: true });
    writeFileSync(join(sources, path), text);
    git("add", "-A");
    git("commit", "-q", "-m", `changes ${path}`);
  };
  return {
    agents, lines, waits, request, commit, git,
    kinds: () => agents.calls.map((call) => call.kind),
    /** Builds with a new builder, as after a restart of the harness. */
    build: (given: TaskRequest, signal = new AbortController().signal) =>
      taskBuilder({ goal, worktrees, checkpointer, store, log }, shared)(given, signal),
  };
}

const placed = ({ folder }: TaskRequest) => readFileSync(join(folder, file), "utf8");

test("a task is written, checked and reviewed, and its change is put into the engine's folder", async () => {
  const run = await wave({
    "goal-review": (_call, attempt) => ({
      answer: attempt === 1
        ? revise("Say why.")
        : { verdict: "approve", summary: "It holds.", findings: [] },
    }),
    "goal-dev": (call, attempt) => changed({ [file]: `${good}// ${attempt}\r\n` })(call),
  });
  const request = run.request();
  const { end, text } = await run.build(request);
  equal(end, "ready", text);
  match(text, /^2 rounds, 2 reviews\. The model no longer loads itself\.$/);
  deepEqual(run.kinds(), ["goal-dev", "goal-review", "goal-dev", "goal-review"]);
  equal(placed(request), `${good}// 2\r\n`);
  // Nothing is staged: the engine commits what it finds.
  const status = execFileSync("git", ["status", "--porcelain"], { cwd: request.folder });
  equal(status.toString("utf8"), ` M ${file}\n`);
});

test("a task that was stopped goes on after its last finished round", async () => {
  const run = await wave({
    "goal-review": (_call, attempt) =>
      attempt === 1
        ? { hang: true }
        : { answer: { verdict: "approve", summary: "It holds.", findings: [] } },
  });
  const request = run.request();
  const stop = new AbortController();
  const stopped = run.build(request, stop.signal);
  while (!run.kinds().includes("goal-review")) await new Promise((next) => setTimeout(next, 10));
  stop.abort();
  await rejects(stopped);
  equal(existsSync(join(request.folder, "Core", "XmlManager.cs")), true);
  notEqual(placed(request), good);

  equal((await run.build(request)).end, "ready");
  deepEqual(run.kinds(), ["goal-dev", "goal-review", "goal-review"]);
  equal(placed(request), good);

  // Killed after its end, before the engine took it in: nothing is paid for again.
  const again = run.request();
  equal((await run.build(again)).end, "ready");
  equal(run.kinds().length, 3);
  equal(placed(again), good);
});

test("after a stop, the work goes on upon what landed meanwhile, or starts over when it clashes", async () => {
  for (const [path, text, kinds] of [
    ["Core/Other.cs", "class Other { }\r\n", ["goal-dev", "goal-review", "goal-review"]],
    [file, "class XmlManager { int other; }", ["goal-dev", "goal-review", "goal-dev", "goal-review"]],
  ] as const) {
    const run = await wave({
      "goal-review": (_call, attempt) =>
        attempt === 1
          ? { hang: true }
          : { answer: { verdict: "approve", summary: "It holds.", findings: [] } },
    });
    const stop = new AbortController();
    const stopped = run.build(run.request(), stop.signal);
    while (!run.kinds().includes("goal-review")) await new Promise((next) => setTimeout(next, 10));
    stop.abort();
    await rejects(stopped);
    run.commit(path, text);
    const request = run.request();
    const { end, text: said } = await run.build(request);
    equal(end, "ready", said);
    deepEqual(run.kinds(), kinds);
    equal(placed(request), good);
    const other = execFileSync("git", ["status", "--porcelain"], { cwd: request.folder });
    equal(other.toString("utf8"), ` M ${file}\n`);
  }
});

test("a usage limit makes the task wait, and only the stopped job runs again", async () => {
  const run = await wave({
    "goal-dev": (call, attempt) => {
      if (attempt > 1) return changed({ [file]: good })(call);
      const failure = { kind: "quota_exhausted", message: "limit reached", resetsAt: null };
      return { failure: failure as never };
    },
  });
  const request = run.request();
  equal((await run.build(request)).end, "ready");
  deepEqual(run.waits, [60_000]);
  deepEqual(run.kinds(), ["goal-dev", "goal-dev", "goal-review"]);
});

test("a change of a file the task does not name goes back before the review", async () => {
  const run = await wave({
    "goal-dev": (call, attempt) => {
      if (attempt === 1) return changed({ [file]: good, "Core/Stray.cs": "class S { }\r\n" })(call);
      match(call.prompt, /names other files than these, so undo them: Core\/Stray\.cs/);
      execFileSync("git", ["rm", "-q", "-f", "Core/Stray.cs"], { cwd: call.workspace.folder });
      return changed({ [file]: good })(call);
    },
  });
  const request = run.request();
  equal((await run.build(request)).end, "ready");
  deepEqual(run.kinds(), ["goal-dev", "goal-dev", "goal-review"]);
  equal(existsSync(join(request.folder, "Core", "Stray.cs")), false);
});

test("a task that runs out of rounds is blocked with the reason, and a new try starts over", async () => {
  const run = await wave({ "goal-dev": changed({ [file]: "class XmlManager { int a; }\r\n" }) });
  const before = await run.build(run.request());
  equal(before.end, "blocked");
  match(before.text, /^given up at progress: .*still has 1 forbidden uses/);
  run.agents.reply = goalReply();
  const request = run.request();
  equal((await run.build(request)).end, "ready");
  equal(placed(request), good);
});

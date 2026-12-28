import { deepStrictEqual, equal, match, rejects, throws } from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import { PooledAgentRunner } from "../src/agents/pooled-agent-runner.js";
import { GitCommandError, pastOtherWorktrees } from "../src/git/branch-git.js";
import { MemoryGate } from "../src/host/memory-gate.js";
import { SharedSlots } from "../src/host/shared-slots.js";
import { BesideRound, besideRestMilliseconds, pausesWithLoop, sleepUnlessStopped, type BesideKind, type BesideResult, type LastThread } from "../src/loop-driver/beside-round.js";
import { earlierThread, loopPaths, writeLoopDocument, type LoopDocument } from "../src/loop-driver/loop-document.js";
import { superviseLoop, type LoopRun } from "../src/loop-driver/supervise-loop.js";
import { setPaused } from "../src/loop/loop-control.js";
import { scratch } from "./diagnosis-fixtures.js";
import { holdLocks } from "./lock-holder.js";
import { publishingRepository } from "./publication-fixtures.js";

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function document(status: LoopDocument["status"] = "running"): LoopDocument {
  return {
    schemaVersion: 1, loopId: "loop-1", startedUtc: "2026-12-26T10:00:00Z", status, threads: [], options: { arguments: [], maxRuns: null, pullRequests: true },
    iterations: [{ thread: "wf-1", endedUtc: "2026-12-26T11:00:00Z" }, { thread: "wf-2", endedUtc: null }] as never,
  };
}

/** Work beside a loop, each piece of which ends when the test says so or when it is aborted. */
function harness() {
  const state = { due: "a gap" as string | null, held: null as string | null, isStopped: false, now: 0, document: document(), earlier: null as string | null };
  const jobs: { readonly kind: BesideKind; readonly thread: string; readonly isEarlier: boolean; readonly signal: AbortSignal; readonly end: (result?: Partial<BesideResult>) => Promise<void> }[] = [];
  const work = (last: LastThread & { readonly kind: BesideKind }) => (signal: AbortSignal) => new Promise<BesideResult>((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")));
    jobs.push({ ...last, signal, end: async (result = {}) => {
      resolve({ reason: "done", ...result });
      await tick();
    } });
  });
  const lines: string[] = [];
  const beside = new BesideRound({
    readLoop: () => state.document, stopRequested: () => state.isStopped, earlierThread: () => state.earlier, due: (_, last, awaiting) => {
      const kind = (["ability", "tool"] as const).find((item) => !awaiting.has(item));
      return state.due === null || kind === undefined ? null : { kind, reason: state.due, run: work({ ...last, kind }) };
    }, heldBack: () => state.held, log: (line) => lines.push(line), now: () => state.now,
  });
  return { state, jobs, lines, beside };
}

test("one job at a time runs beside the thread, for the thread that ended last, and none while something speaks against it", async () => {
  const { state, jobs, lines, beside } = harness();
  state.held = "1000 MB of memory are free";
  beside.look("loop-1");
  state.held = "900 MB of memory are free";
  beside.look("loop-1");
  equal(lines.length, 1);
  state.held = null;
  for (const change of [{ due: null }, { isStopped: true }, { document: document("converged") }]) {
    const before = { ...state };
    Object.assign(state, change);
    beside.look("loop-1");
    Object.assign(state, before);
  }
  equal(jobs.length, 0);
  beside.look("loop-1");
  beside.look("loop-1");
  deepStrictEqual(jobs.map((job) => job.thread), ["wf-1"]);
  await jobs[0]!.end();
  equal(beside.isBusy, false);
  beside.look("loop-1");
  await jobs[1]!.end({ isCutShort: true });
  beside.look("loop-1");
  equal(jobs.length, 2);
  state.now += besideRestMilliseconds;
  beside.look("loop-1");
  equal(jobs.length, 3);
  await beside.end(false);
  equal(beside.isBusy, false);
});

test("a loop that has ended no thread yet starts work from the last one of the loops before it", async () => {
  const { state, jobs, beside } = harness();
  state.document = { ...document(), iterations: [{ thread: "wf-1", endedUtc: null }] as never };
  beside.look("loop-1");
  equal(jobs.length, 0);
  state.earlier = "wf-0";
  beside.look("loop-1");
  await jobs[0]!.end();
  state.document = document();
  beside.look("loop-1");
  deepStrictEqual(jobs.map((job) => [job.thread, job.isEarlier]), [["wf-0", true], ["wf-1", false]]);
  await beside.end(false);
});

test("the last thread of the earlier loops is the one that ended last, whatever loop ran it", () => {
  const paths = loopPaths(scratch("workflow-earlier-"));
  equal(earlierThread(paths, "loop-3"), null);
  const loop = (loopId: string, threads: readonly (readonly [string, string | null])[]) => writeLoopDocument(paths.document(loopId), {
    ...document(), loopId, iterations: threads.map(([thread, endedUtc]) => ({ thread, startedUtc: "2026-12-26T10:00:00Z", endedUtc, exitStatus: null, summary: null, tuning: null, decision: null })),
  });
  loop("loop-1", [["wf-1", "2026-12-26T12:00:00Z"], ["wf-2", "2026-12-26T14:00:00Z"], ["wf-3", null]]);
  loop("loop-2", [["wf-4", "2026-12-26T13:00:00Z"]]);
  loop("loop-3", [["wf-5", "2026-12-26T15:00:00Z"]]);
  mkdirSync(paths.folder("loop-4"), { recursive: true });
  writeFileSync(paths.document("loop-4"), "{");
  equal(earlierThread(paths, "loop-3"), "wf-2");
});

test("work that waits for a newer program lets the other work go on, and is looked at again after the thread", async () => {
  const { state, jobs, beside } = harness();
  beside.look("loop-1");
  await jobs[0]!.end({ awaitsProgram: true });
  beside.look("loop-1");
  await jobs[1]!.end();
  state.document = { ...document(), iterations: [{ thread: "wf-2", endedUtc: "2026-12-26T12:00:00Z" }] as never };
  beside.look("loop-1");
  deepStrictEqual(jobs.map((job) => [job.kind, job.thread]), [["ability", "wf-1"], ["tool", "wf-1"], ["ability", "wf-2"]]);
  await beside.end(false);
});

test("a stop request lets the job end its step, and any other end of the loop ends it at once", async () => {
  const stopped = harness();
  stopped.beside.look("loop-1");
  const end = stopped.beside.end(true);
  equal(stopped.jobs[0]!.signal.aborted, false);
  await stopped.jobs[0]!.end();
  await end;
  const other = harness();
  other.beside.look("loop-1");
  await other.beside.end(false);
  match(other.lines.at(-1)!, /aborted/);
});

const ended = (exitStatus: number): LoopRun => ({ exitStatus, log: [], loopId: "loop-1" });

/** Runs the supervisor over loops that end as given, each after `during` ran. */
async function supervise(work: ReturnType<typeof harness>, runs: readonly LoopRun[], during: (index: number) => Promise<void> = async () => undefined) {
  const started: (readonly string[])[] = [];
  const developed: (string | undefined)[] = [];
  const status = await superviseLoop(["--pull-requests"], {
    beside: work.beside, readLoop: () => work.state.document, stopRequested: () => work.state.isStopped, log: (line) => work.lines.push(line), sleep: async () => undefined,
    run: async (args, onLoop) => {
      started.push(args);
      onLoop?.("loop-1");
      await during(started.length - 1);
      return runs[started.length - 1]!;
    },
    repair: async () => ({ goOn: false, reason: "not the code" }),
    develop: async (request) => {
      developed.push(request.only);
      return { goOn: false, reason: "nothing" };
    },
  });
  return { status, started, developed };
}

test("the work goes on over the end of a thread, the next one does not wait for it, and it ends with the loop", async () => {
  const work = harness();
  const { status, started, developed } = await supervise(work, [ended(4), ended(3)]);
  deepStrictEqual([status, developed, work.jobs.length, work.jobs[0]!.signal.aborted], [3, ["takeIn"], 1, true]);
  deepStrictEqual(started[1], ["--resume", "loop-1", "--hands-over", "wf-2"]);
});

test("while nothing may run beside a thread, the work is done between two as before", async () => {
  const work = harness();
  work.state.held = "the week has little room";
  const { developed } = await supervise(work, [ended(4), ended(3)]);
  deepStrictEqual([developed, work.jobs.length], [[undefined], 0]);
});

test("a loop with nothing else to do waits for the work beside it before it looks for more", async () => {
  const work = harness();
  const running = supervise(work, [ended(0)], async () => void (work.state.document = document("converged")));
  await tick();
  await tick();
  equal(work.beside.isBusy, true);
  await work.jobs[0]!.end();
  deepStrictEqual((await running).developed, [undefined]);
});

test("the work pauses with the loop, and starts no job after a stop request", async () => {
  const folder = scratch("workflow-beside-");
  let isStopped = false;
  const ran: string[] = [];
  const { node, beforeJob } = pausesWithLoop(folder, () => isStopped, async (tree) => {
    ran.push(tree);
    return { passed: true, output: "" };
  }, new AbortController().signal, 5);
  setPaused(folder, "desktop", true, new Date());
  await beforeJob();
  setPaused(folder, null, true, new Date());
  const waiting = Promise.all([node("tree", []), beforeJob()]);
  await new Promise((resolve) => setTimeout(resolve, 30));
  deepStrictEqual(ran, []);
  setPaused(folder, null, false, new Date());
  await waiting;
  deepStrictEqual(ran, ["tree"]);
  setPaused(folder, null, true, new Date());
  isStopped = true;
  await rejects(beforeJob(), /asked to stop/);
});

test("the processes of a checkout share the places for model jobs, and a killed one gives its places back", async () => {
  const folder = scratch("workflow-slots-");
  const slots = new SharedSlots(folder, "model", 5);
  const other = await holdLocks(join(folder, "model-1.lock"));
  const started: string[] = [];
  let finish = () => {};
  const adapter = { run: async (job: { readonly label: string }) => {
    started.push(job.label);
    if (job.label === "first") await new Promise<void>((resolve) => (finish = resolve));
    return { ok: true } as never;
  } };
  const runner = () => new PooledAgentRunner({ claude: adapter, codex: adapter, "claude-api": adapter } as never, 2, MemoryGate.open(), slots);
  const job = (label: string, more: Partial<AgentJob<unknown>> = {}) => ({ label, choice: { provider: "claude" }, ...more }) as AgentJob<unknown>;
  // Two pools, as two processes have them.
  const first = runner().run(job("first"));
  const second = runner().run(job("second"));
  const stop = new AbortController();
  const third = rejects(runner().run(job("third", { signal: stop.signal })), /waited for its turn/);
  await runner().run(job("fourth", { giveUpWaiting: () => true, mayStart: () => false }));
  stop.abort();
  await third;
  deepStrictEqual(started, ["first"]);
  await other.kill();
  await second;
  finish();
  await first;
  deepStrictEqual(started, ["first", "second"]);
});

test("a thread that merges and work beside it use worktrees of the same repository at the same time", async () => {
  const { folder, plain } = publishingRepository({ "a.txt": "a\n" });
  const run = (role: string) => new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", "workflow/tests/worktree-user.ts", role, folder], { stdio: ["ignore", "ignore", "pipe"] });
    let errors = "";
    child.stderr.setEncoding("utf8").on("data", (text: string) => void (errors += text));
    child.on("error", reject).on("close", (status) => resolve(status === 0 ? "" : `${role}: ${errors}`));
  });
  deepStrictEqual(await Promise.all([run("thread"), run("beside")]), ["", ""]);
  deepStrictEqual([plain("show", "HEAD:thread"), plain("show", "refs/kept:beside"), plain("worktree", "list").split("\n").length], ["12", "12", 1]);
});

test("a wait for a usage limit ends with a stop request or an abort, and else with its time", async () => {
  let polls = 0;
  await rejects(sleepUnlessStopped(() => ++polls > 2, 1)(60_000), /the loop was asked to stop/);
  await sleepUnlessStopped(() => false, 2)(5);
  await rejects(sleepUnlessStopped(() => false, 1)(60_000, AbortSignal.abort()));
});

test("a process waits while another works on the worktrees, and goes on when that one is killed", async () => {
  const { folder, plain } = publishingRepository({ "a.txt": "a\n" });
  const other = await holdLocks(join(folder, ".git", "workflow-worktrees.lock"));
  const child = spawn(process.execPath, ["--import", "tsx", "workflow/tests/worktree-user.ts", "beside", folder], { stdio: "ignore" });
  const ended = new Promise<number | null>((resolve) => void child.on("close", resolve));
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  deepStrictEqual([child.exitCode, plain("worktree", "list").split("\n").length], [null, 1]);
  await other.kill();
  equal(await ended, 0);
});

test("a command that met a registration that vanished runs again, and any other failure is one", () => {
  const failing = (times: number, stderr: string) => {
    let runs = 0;
    return () => {
      if (runs++ < times) throw new GitCommandError("git failed", 128, "", stderr);
      return runs;
    };
  };
  for (const stderr of ["fatal: bad object worktrees/thread-4/HEAD\nerror: . did not send all necessary objects", "fatal: failed to read D:/a/.git/worktrees/thread-4/commondir: No such file or directory"]) equal(pastOtherWorktrees(failing(3, stderr)), 4);
  throws(() => pastOtherWorktrees(failing(100, "fatal: bad object worktrees/lost/HEAD")), /git failed/);
  throws(() => pastOtherWorktrees(failing(1, "fatal: bad object 1234")), /git failed/);
});

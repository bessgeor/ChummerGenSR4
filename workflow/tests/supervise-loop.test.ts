import { deepStrictEqual, equal } from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { scratch } from "./diagnosis-fixtures.js";
import type { LoopDocument } from "../src/loop-driver/loop-document.js";
import type { RepairResult } from "../src/self/self-repair.js";
import { processLoop, superviseLoop, type LoopRun, type SupervisorDependencies } from "../src/loop-driver/supervise-loop.js";

const loopDocument = (loopId: string, status: LoopDocument["status"], options: Partial<LoopDocument["options"]> = {}, threads = 0): LoopDocument => ({
  schemaVersion: 1, loopId, startedUtc: "2026-12-24T10:00:00Z", status, threads: [], iterations: Array.from({ length: threads }) as never,
  options: { arguments: ["--case", "a"], maxRuns: null, saturation: 2, pullRequests: true, ...options },
});

type Script = {
  readonly repaired?: boolean;
  readonly stopped?: boolean;
  readonly aborted?: boolean;
  /** What each look at the program comes to; the last one repeats. */
  readonly results?: readonly RepairResult[];
  readonly otherGoals?: SupervisorDependencies["otherGoals"];
};

/** Runs the supervisor over loops that end as given; every repair goes on while `repaired` says so. */
async function supervise(runs: readonly LoopRun[], documents: readonly LoopDocument[], options: Script = {}) {
  const started: (readonly string[])[] = [];
  const failures: string[] = [];
  const developed: string[] = [];
  let sleeps = 0;
  let looks = 0;
  const controller = new AbortController();
  if (options.aborted === true) controller.abort();
  const result = (): RepairResult => options.results?.[Math.min(looks++, options.results.length - 1)] ?? { goOn: options.repaired !== false, reason: "r" };
  const status = await superviseLoop(["--pull-requests"], {
    run: async (args) => {
      started.push(args);
      return runs[started.length - 1]!;
    },
    readLoop: (loopId) => documents.find((item) => item.loopId === loopId) ?? null, stopRequested: () => options.stopped === true, log: () => undefined, signal: controller.signal,
    repair: async (failure) => {
      failures.push(`${failure.loopId} ${failure.exitStatus}`);
      return result();
    },
    develop: async ({ loopId, thread, isIdle }) => {
      developed.push(`${loopId} ${thread} ${isIdle ? "idle" : "between"}`);
      return result();
    },
    sleep: async () => void sleeps++,
    ...(options.otherGoals === undefined ? {} : { otherGoals: options.otherGoals }),
  });
  return { status, started, failures, developed, sleeps };
}

const ended = (loopId: string, exitStatus: number | null): LoopRun => ({ exitStatus, log: [], loopId });
const fine: LoopRun = { exitStatus: 0, log: [], loopId: null };

test("a stopped loop is resumed and a failed one is started again with its options, once it is repaired", async () => {
  const { status, started, failures } = await supervise([ended("loop-1", 3), fine], [loopDocument("loop-1", "running")]);
  deepStrictEqual([status, started, failures], [0, [["--pull-requests", "--hands-over", "none"], ["--resume", "loop-1", "--hands-over", "none"]], ["loop-1 3"]]);
  const failed = await supervise([ended("loop-1", 2), fine], [loopDocument("loop-1", "failed", { maxRuns: 5 }, 2)]);
  deepStrictEqual(failed.started[1], ["--case", "a", "--max-runs", "3", "--saturation", "2", "--pull-requests", "--hands-over", "none"]);
  const goals = await supervise([ended("loop-1", 2), fine], [loopDocument("loop-1", "failed", { arguments: [], goals: true })]);
  deepStrictEqual(goals.started[1], ["--saturation", "2", "--pull-requests", "--goals", "--hands-over", "none"]);
});

test("a loop that ended well, was stopped by a person, never started or publishes nothing is not repaired", async () => {
  const documents = [loopDocument("loop-1", "running")];
  equal((await supervise([fine], documents)).failures.length, 0);
  deepStrictEqual((await supervise([ended("loop-1", 3)], documents, { aborted: true })).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], documents, { stopped: true })).failures, []);
  deepStrictEqual((await supervise([{ exitStatus: 3, log: ["Setup error: no profile"], loopId: null }], documents)).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], [loopDocument("loop-1", "running", { pullRequests: false })])).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], [loopDocument("loop-1", "converged")])).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 1)], documents)).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", null)], documents)).status, 3);
});

test("a loop that could not be repaired ends with its own exit status", async () => {
  const { status, started, failures } = await supervise([ended("loop-1", 2)], [loopDocument("loop-1", "failed")], { repaired: false });
  deepStrictEqual([status, started.length, failures], [2, 1, ["loop-1 2"]]);
});

const withThread = (status: LoopDocument["status"], options: Partial<LoopDocument["options"]> = {}) => ({ ...loopDocument("loop-1", status, options), iterations: [{ thread: "wf-1" }] as never });
const waiting: RepairResult = { goOn: false, reason: "waits", waitsFor: "https://example.test/1" };

test("between two threads the supervisor works on the program, and the loop goes on whatever came of it, without asking again for the same thread", async () => {
  for (const [result, lookedAt] of [[{ goOn: false, reason: "gave up" }, "wf-1"], [waiting, "wf-1"], [{ goOn: true, reason: "updated" }, "none"]] as const) {
    const { status, started, developed, failures, sleeps } = await supervise([ended("loop-1", 4), fine], [withThread("running")], { results: [result] });
    deepStrictEqual([status, started, developed, failures, sleeps], [
      0, [["--pull-requests", "--hands-over", "none"], ["--resume", "loop-1", "--hands-over", lookedAt]], ["loop-1 wf-1 between"], [], 0,
    ]);
  }
});

test("a loop with nothing else to do waits for the review of a proposal, and starts anew with the merged program", async () => {
  const converged = withThread("converged", { maxRuns: 5 });
  const night = { ...waiting, reason: "gh failed", isUnknown: true };
  const done = await supervise([ended("loop-1", 0), { ...fine, loopId: null }], [converged], { results: [{ ...waiting, isUnknown: true }, night, waiting, { goOn: true, reason: "merged" }] });
  deepStrictEqual([done.status, done.sleeps, done.developed.length, done.started[1]], [0, 3, 4, ["--case", "a", "--max-runs", "4", "--saturation", "2", "--pull-requests", "--hands-over", "none"]]);
  const nothing = await supervise([ended("loop-1", 0)], [converged], { results: [{ goOn: false, reason: "all reached" }] });
  deepStrictEqual([nothing.status, nothing.started.length, nothing.sleeps], [0, 1, 0]);
});

test("an open proposal lets the loop go on once after its failure, and is waited for when it fails again", async () => {
  const { started, failures, sleeps } = await supervise([ended("loop-1", 3), ended("loop-1", 3), fine], [withThread("running")], { results: [waiting, waiting, { goOn: true, reason: "merged" }] });
  deepStrictEqual([started.length, failures.length, sleeps], [3, 3, 1]);
  const other = await supervise([ended("loop-1", 3), { ...ended("loop-1", 3), log: ["Setup error: another"] }, fine], [withThread("running")], { results: [waiting] });
  deepStrictEqual([other.started.length, other.sleeps], [3, 0]);
});

test("the loop's process passes its output on, and its loop is known however much it printed since", async () => {
  const script = join(scratch("workflow-supervise-"), "loop.ts");
  writeFileSync(script, `console.log("Loop loop-7: started " + process.argv[2]);\nfor (let line = 0; line < 1000; line++) console.log("capture " + line);\nprocess.stderr.write("crashed");\nprocess.exitCode = 3;\n`);
  let written = "";
  const run = await processLoop(script, resolve("."), (text) => void (written += text))(["--x"]);
  deepStrictEqual([run.exitStatus, run.loopId, run.log.length, run.log.includes("crashed"), written.startsWith("Loop loop-7: started --x")], [3, "loop-7", 400, true, true]);
});

test("a loop with nothing left to do waits for the loops of the other goals and then looks for goals again", async () => {
  let isBusy = true;
  const calls: string[] = [];
  const otherGoals = {
    get isBusy() { return isBusy; }, watch: () => undefined, unwatch: () => undefined,
    ended: async () => { calls.push("ended"); isBusy = false; }, end: async () => void calls.push("end"),
  };
  const { started, status } = await supervise([ended("loop-1", 0), ended("loop-2", 0)],
    ["loop-1", "loop-2"].map((loopId) => loopDocument(loopId, "converged", { arguments: [], goals: true })), { repaired: false, otherGoals });
  deepStrictEqual([status, started.length, calls], [0, 2, ["ended", "end"]]);
  deepStrictEqual(started[1]?.slice(-3), ["--goals", "--hands-over", "none"]);
});

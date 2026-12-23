import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { LoopDocument } from "../src/loop-driver/loop-document.js";
import { superviseLoop, type LoopRun } from "../src/loop-driver/supervise-loop.js";

const loopDocument = (loopId: string, status: LoopDocument["status"], options: Partial<LoopDocument["options"]> = {}, threads = 0): LoopDocument => ({
  schemaVersion: 1, loopId, startedUtc: "2026-12-24T10:00:00Z", status, threads: [], iterations: Array.from({ length: threads }) as never,
  options: { arguments: ["--case", "a"], maxRuns: null, saturation: 2, pullRequests: true, ...options },
});

/** Runs the supervisor over loops that end as given; every repair goes on while `repaired` says so. */
async function supervise(runs: readonly LoopRun[], documents: readonly LoopDocument[], options: { repaired?: boolean; stopped?: boolean; aborted?: boolean } = {}) {
  const started: (readonly string[])[] = [];
  const failures: string[] = [];
  const controller = new AbortController();
  if (options.aborted === true) controller.abort();
  const status = await superviseLoop(["--pull-requests"], {
    run: async (args) => {
      started.push(args);
      return runs[started.length - 1]!;
    },
    readLoop: (loopId) => documents.find((item) => item.loopId === loopId) ?? null, stopRequested: () => options.stopped === true, log: () => undefined, signal: controller.signal,
    repair: async (failure) => {
      failures.push(`${failure.loopId} ${failure.exitStatus}`);
      return { goOn: options.repaired !== false, reason: "r" };
    },
  });
  return { status, started, failures };
}

const ended = (loopId: string, exitStatus: number): LoopRun => ({ exitStatus, log: [`Loop ${loopId}: E:\\x\\loop.json`, `Loop ${loopId} ended`] });
const fine: LoopRun = { exitStatus: 0, log: [] };

test("a stopped loop is resumed and a failed one is started again with its options, once it is repaired", async () => {
  deepStrictEqual(await supervise([ended("loop-1", 3), fine], [loopDocument("loop-1", "running")]), { status: 0, started: [["--pull-requests"], ["--resume", "loop-1"]], failures: ["loop-1 3"] });
  const failed = await supervise([ended("loop-1", 2), fine], [loopDocument("loop-1", "failed", { maxRuns: 5 }, 2)]);
  deepStrictEqual(failed.started[1], ["--case", "a", "--max-runs", "3", "--saturation", "2", "--pull-requests"]);
});

test("a loop that ended well, was stopped by a person, never started or publishes nothing is not repaired", async () => {
  const documents = [loopDocument("loop-1", "running")];
  equal((await supervise([fine], documents)).failures.length, 0);
  deepStrictEqual((await supervise([ended("loop-1", 3)], documents, { aborted: true })).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], documents, { stopped: true })).failures, []);
  deepStrictEqual((await supervise([{ exitStatus: 3, log: ["Setup error: no profile"] }], documents)).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], [loopDocument("loop-1", "running", { pullRequests: false })])).failures, []);
});

test("a loop that could not be repaired ends with its own exit status", async () => {
  deepStrictEqual(await supervise([ended("loop-1", 2)], [loopDocument("loop-1", "failed")], { repaired: false }), { status: 2, started: [["--pull-requests"]], failures: ["loop-1 2"] });
});

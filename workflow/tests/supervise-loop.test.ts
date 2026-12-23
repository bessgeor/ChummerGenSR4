import { deepStrictEqual, equal } from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { scratch } from "./diagnosis-fixtures.js";
import type { LoopDocument } from "../src/loop-driver/loop-document.js";
import { processLoop, superviseLoop, type LoopRun } from "../src/loop-driver/supervise-loop.js";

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

const ended = (loopId: string, exitStatus: number | null): LoopRun => ({ exitStatus, log: [], loopId });
const fine: LoopRun = { exitStatus: 0, log: [], loopId: null };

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
  deepStrictEqual((await supervise([{ exitStatus: 3, log: ["Setup error: no profile"], loopId: null }], documents)).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], [loopDocument("loop-1", "running", { pullRequests: false })])).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 3)], [loopDocument("loop-1", "converged")])).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", 1)], documents)).failures, []);
  deepStrictEqual((await supervise([ended("loop-1", null)], documents)).status, 3);
});

test("a loop that could not be repaired ends with its own exit status", async () => {
  deepStrictEqual(await supervise([ended("loop-1", 2)], [loopDocument("loop-1", "failed")], { repaired: false }), { status: 2, started: [["--pull-requests"]], failures: ["loop-1 2"] });
});

test("the loop's process passes its output on, and its loop is known however much it printed since", async () => {
  const script = join(scratch("workflow-supervise-"), "loop.ts");
  writeFileSync(script, `console.log("Loop loop-7: started " + process.argv[2]);\nfor (let line = 0; line < 1000; line++) console.log("capture " + line);\nprocess.stderr.write("crashed");\nprocess.exitCode = 3;\n`);
  let written = "";
  const run = await processLoop(script, resolve("."), (text) => void (written += text))(["--x"]);
  deepStrictEqual([run.exitStatus, run.loopId, run.log.length, run.log.includes("crashed"), written.startsWith("Loop loop-7: started --x")], [3, "loop-7", 400, true, true]);
});

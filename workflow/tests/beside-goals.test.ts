import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { BesideGoals, type BesideGoalsDependencies } from "../src/loop-driver/beside-goals.js";
import type { Iteration, LoopDocument, LoopStatus } from "../src/loop-driver/loop-document.js";
import { handOverStatus } from "../src/loop-driver/run-loop.js";

function loopOf(loopId: string, status: LoopStatus, threads: Partial<Iteration>[]): LoopDocument {
  return {
    schemaVersion: 1,
    loopId,
    startedUtc: "2026-12-27T10:00:00Z",
    options: { arguments: ["--no-ocr"], maxRuns: 9, saturation: 2, pullRequests: true, goals: true },
    status,
    iterations: threads.map((thread) => ({
      startedUtc: "2026-12-27T10:00:00Z",
      endedUtc: null,
      exitStatus: null,
      summary: null,
      tuning: null,
      decision: null,
      thread: "t1",
      ...thread,
    })),
    threads: [],
  };
}

/** Loops beside `loop-main`; each run of a goal's loop ends as `runs` says and leaves the loop it gives. */
function beside(
  runs: readonly { readonly exit: number | null; readonly leaves?: LoopDocument }[],
  more: Partial<BesideGoalsDependencies> = {},
) {
  const seen: string[] = [];
  const claims = new Set<string>();
  let main = loopOf("loop-main", "running", [{ goal: "model" }]);
  let newest: LoopDocument | null = null;
  let count = 0;
  let isStopped = false;
  const goals = new BesideGoals({
    readLoop: () => main,
    stopRequested: () => isStopped,
    goals: (current) => (current === "model" ? ["tool"] : []),
    isClaimed: (goal) => claims.has(goal),
    claim: (goal) => void claims.add(goal),
    unclaim: (goal) => void claims.delete(goal),
    prepare: async () => void seen.push("prepare"),
    newest: () => newest,
    run: async (goal, args) => {
      seen.push(`${goal}: ${args.join(" ")}`);
      const run = runs[count++]!;
      newest = run.leaves ?? newest;
      return { exitStatus: run.exit, log: [], loopId: "loop-tool" };
    },
    follow: () => undefined,
    isPaused: () => false,
    heldBack: () => null,
    sleep: async () => undefined,
    log: (line) => void seen.push(line),
    ...more,
  });
  const stop = () => (isStopped = true);
  return { goals, seen, claims, stop, setMain: (next: LoopDocument) => (main = next) };
}

const start = "tool: --no-ocr --no-discovery --goal tool --saturation 2 --pull-requests --beside none";
const intro = "Goal tool: worked on beside loop loop-main, in a folder of its own.";

test("a goal's loop goes on a thread at a time, and its folder is made ready between them", async () => {
  const after = loopOf("loop-tool", "running", [{ thread: "a", endedUtc: "x" }]);
  const met = loopOf("loop-tool", "converged", [
    { decision: { next: "converged", reasons: ["the goal tool is met"] } },
  ]);
  const { goals, seen, claims } = beside([
    { exit: handOverStatus, leaves: after },
    { exit: 0, leaves: met },
  ]);
  goals.watch("loop-main");
  equal(goals.isBusy, true);
  await goals.ended();
  // It is not tried again.
  goals.look();
  goals.unwatch();
  deepStrictEqual(seen, [
    intro,
    "prepare",
    start,
    "prepare",
    "tool: --resume loop-tool --beside a",
    "Goal tool: its loop ended, the goal tool is met.",
  ]);
  deepStrictEqual([...claims], ["tool"]);
});

test("no goal is started between two threads, for a loop with one goal, or while something is short", () => {
  const { goals, seen, claims, setMain } = beside([], { heldBack: () => "memory is short" });
  const main = loopOf("loop-main", "running", [{ goal: "model" }]);
  setMain(loopOf("loop-main", "running", [{ goal: "model", endedUtc: "x" }]));
  goals.watch("loop-main");
  setMain({ ...main, options: { ...main.options, goals: false } });
  goals.look();
  deepStrictEqual(seen, []);
  setMain(main);
  goals.look();
  goals.look();
  goals.unwatch();
  deepStrictEqual(seen, ["Goal tool: not started beside the loop, memory is short."]);
  deepStrictEqual([...claims], []);
});

test("a goal that the loop may have chosen meanwhile stays the loop's", () => {
  const { goals, claims, setMain, seen } = beside([], {
    claim: (goal) => {
      claims.add(goal);
      setMain(loopOf("loop-main", "running", [{ goal: "model", endedUtc: "x" }]));
    },
  });
  goals.watch("loop-main");
  goals.unwatch();
  deepStrictEqual([seen, [...claims], goals.isBusy], [[], [], false]);
});

test("a loop that fails three times in a row is left alone, and a stop ends the others' work", async () => {
  const { goals, seen } = beside([{ exit: 3 }, { exit: null }, { exit: 2 }]);
  goals.watch("loop-main");
  await goals.ended();
  goals.unwatch();
  equal(seen.filter((line) => line.startsWith("tool:")).length, 3);
  equal(seen.at(-1), "Goal tool: its loop ended with 2, for the 3rd time in a row; a person has to look.");

  const other = beside([{ exit: 0, leaves: loopOf("loop-tool", "stopped", []) }]);
  other.goals.watch("loop-main");
  other.stop();
  await other.goals.end();
  equal(other.goals.isBusy, false);
});

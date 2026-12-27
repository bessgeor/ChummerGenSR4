import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { setupErrorStatus } from "../graph/run-workflow.js";
import { SetupError } from "../host/setup-error.js";
import { signatureOf, type LoopFailure } from "../self/failure.js";
import type { AbilityRequest } from "../self/develop-ability.js";
import type { RepairResult } from "../self/self-repair.js";
import type { BesideGoals } from "./beside-goals.js";
import type { BesideRound } from "./beside-round.js";
import type { LoopDocument } from "./loop-document.js";
import { handOverStatus } from "./run-loop.js";

export const selfRepairOption = "--self-repair";

/** Lets the loop's process hand over between two threads; its value is the thread whose coverage was looked at without a change, or `none`. */
export const handsOverOption = "--hands-over";

/** How many of the loop's last lines a repair gets. */
const keptLines = 400;

/** How a loop's process ended; null when it was killed. */
export type LoopRun = { readonly exitStatus: number | null; readonly log: readonly string[]; /** The loop it named last. */ readonly loopId: string | null };

const loopLine = /^(?:Resuming loop|Loop) (loop-[\w.-]+?)(?=[:\s])/;
/** 2: failed; 3: stopped by an error; 134: V8 ended the process, such as without memory. */
const failures: readonly (number | null)[] = [2, 3, 134];

/** Runs `npm run loop` with the arguments in a process of its own, whose output it passes on. */
export function processLoop(script: string, folder: string, write: (text: string) => void, env: NodeJS.ProcessEnv = process.env): (args: readonly string[], onLoop?: (loopId: string) => void) => Promise<LoopRun> {
  return (args, onLoop) =>
    new Promise((resolve, reject) => {
      // Ctrl+C reaches the child through the console; it stops its steps and ends by itself.
      const child = spawn(process.execPath, ["--import", "tsx", script, ...args], { cwd: folder, env, stdio: ["inherit", "pipe", "pipe"], windowsHide: false });
      let lines: string[] = [];
      let loopId: string | null = null;
      const keep = (added: readonly string[]) => {
        for (const line of added) {
          const named = loopLine.exec(line)?.[1] ?? loopId;
          if (named !== null && loopId === null) onLoop?.(named);
          loopId = named;
        }
        lines = [...lines, ...added].slice(-keptLines);
      };
      // Each stream keeps its own open line, so neither cuts a line of the other.
      const follow = (stream: Readable) => {
        let open = "";
        stream.setEncoding("utf8").on("data", (text: string) => {
          write(text);
          const parts = (open + text).split(/\r?\n/);
          open = parts.pop()!;
          keep(parts);
        }).on("end", () => keep(open.length === 0 ? [] : [open]));
      };
      follow(child.stdout);
      follow(child.stderr);
      child.on("error", (error) => reject(new SetupError(`The loop could not be started: ${error.message}`)));
      child.on("close", (status) => resolve({ exitStatus: status, log: lines, loopId }));
    });
}

export type SupervisorDependencies = {
  /** Runs the loop; `onLoop` learns its ID once it runs. */
  readonly run: (args: readonly string[], onLoop?: (loopId: string) => void) => Promise<LoopRun>;
  readonly readLoop: (loopId: string) => LoopDocument | null;
  readonly stopRequested: (loopId: string) => boolean;
  readonly repair: (failure: LoopFailure) => Promise<RepairResult>;
  /** Works on an ability the loop lacks, between two threads or when it has nothing else to do. */
  readonly develop: (request: AbilityRequest) => Promise<RepairResult>;
  /** Does that work beside the threads while it may. */
  readonly beside?: BesideRound;
  /** Works toward further goals beside the threads, each in a folder of its own. */
  readonly otherGoals?: Pick<BesideGoals, "watch" | "unwatch" | "isBusy" | "ended" | "end">;
  readonly sleep: (milliseconds: number) => Promise<void>;
  readonly log: (line: string) => void;
  readonly signal?: AbortSignal;
};

/** How to go on after the loop: resume it while it is running, or start one with the options of one that failed or converged for the threads that are left. */
function nextArguments(document: LoopDocument, isIdle: boolean): string[] | null {
  if (document.status === "running") return ["--resume", document.loopId];
  if (document.status !== "failed" && !isIdle) return null;
  const { arguments: options, maxRuns, saturation, pullRequests, goals } = document.options;
  const left = maxRuns === null ? null : maxRuns - document.iterations.length;
  if (left !== null && left <= 0) return null;
  return [
    ...options, ...(left === null ? [] : ["--max-runs", String(left)]), ...(saturation === undefined ? [] : ["--saturation", String(saturation)]),
    ...(pullRequests === true ? ["--pull-requests"] : []), ...(goals === true ? ["--goals"] : []),
  ];
}

/** How often a loop that waits for a review looks for it. */
const reviewPollMilliseconds = 10 * 60_000;
/** For how many of these GitHub may fail to answer. */
const toleratedMisses = 72;
/** After how many different failures the loop goes on while the same proposal is open. */
const toleratedFailures = 3;

/**
 * Runs the loop. After a failure it lets it repair its own code; between two threads, and when it has nothing else to do, it lets it
 * work on an ability it lacks. It then goes on with the program the checkout holds, in a new process that loads it. An open
 * proposal does not stop it: after a failure it goes on once for each kind of failure in spite of it, and it waits for the review when the failure comes back
 * or has nothing else to do. A loop that ended otherwise, that a person stopped, that never started or that publishes nothing
 * ends as it does without a supervisor, with its exit status.
 */
export async function superviseLoop(args: readonly string[], dependencies: SupervisorDependencies): Promise<number> {
  let last: string | null = null;
  try {
    return await supervised(args, dependencies, (loopId) => (last = loopId));
  } finally {
    await Promise.all([dependencies.beside?.end(last !== null && dependencies.stopRequested(last)), dependencies.otherGoals?.end()]);
  }
}

async function supervised(args: readonly string[], dependencies: SupervisorDependencies, onLoop: (loopId: string) => void): Promise<number> {
  const { log, beside, otherGoals } = dependencies;
  const isInterrupted = () => dependencies.signal?.aborted === true;
  let next = args;
  let lookedAt = "none";
  /** The failures after which the loop went on in spite of an open proposal, for each proposal. */
  const wentOn = new Map<string, Set<string>>();
  for (;;) {
    const { exitStatus, log: lines, loopId } = await dependencies.run([...next, handsOverOption, lookedAt], (started) => {
      onLoop(started);
      beside?.watch(started);
      otherGoals?.watch(started);
    });
    beside?.unwatch();
    otherGoals?.unwatch();
    const status = exitStatus ?? setupErrorStatus;
    const document = loopId === null ? null : dependencies.readLoop(loopId);
    const isIdle = exitStatus === 0 && document?.status === "converged" && document.options.pullRequests === true;
    if (exitStatus === 0 && !isIdle) return status;
    const isBetween = exitStatus === handOverStatus;
    const end = (reason: string) => {
      log(`${loopId === null ? "The loop" : `Loop ${loopId}`}: ${isIdle || isBetween ? "ends" : "NOT repaired"}, ${reason}.`);
      return status;
    };
    if (isInterrupted()) return end("it was interrupted");
    if (!isIdle && !isBetween && !failures.includes(exitStatus)) return end(`its process was ended (${exitStatus ?? "killed"})`);
    if (loopId === null || document === null) return end("it did not start");
    if (document.options.pullRequests !== true) return end(`it was started without --pull-requests, which ${selfRepairOption} needs`);
    const following = nextArguments(document, isIdle);
    if (following === null) return end(`it ended ${document.status} and has nothing left to do`);
    // Between two threads the loop itself ends for a stop request, once it is resumed.
    if (!isBetween && dependencies.stopRequested(loopId)) return end("it was asked to stop");
    const thread = document.iterations.at(-1)?.thread ?? null;
    // With nothing else to do, the loop waits for what still runs beside it.
    if (isIdle && beside?.isBusy === true) {
      log(`Loop ${loopId}: waits for the work beside its threads.`);
      await beside.ended();
      if (isInterrupted()) return end("it was interrupted");
      if (dependencies.stopRequested(loopId)) return end("it was asked to stop");
    }
    // What the other goals merged may make the next one ready.
    if (isIdle && otherGoals?.isBusy === true) {
      log(`Loop ${loopId}: waits for the loops of the other goals.`);
      await otherGoals.ended();
      if (isInterrupted()) return end("it was interrupted");
      if (dependencies.stopRequested(loopId)) return end("it was asked to stop");
      next = following;
      continue;
    }
    // What may run beside the threads does not hold up the next one.
    const isBeside = isBetween && beside?.mayRun(loopId) === true;
    const failure: LoopFailure = { loopId, exitStatus: status, log: lines };
    const look = () => (isIdle || isBetween
      ? thread === null ? Promise.resolve({ goOn: false, reason: "it ran no thread" }) : dependencies.develop({ loopId, thread, isIdle, ...(isBeside ? { only: "takeIn" as const } : {}) })
      : dependencies.repair(failure)).catch((error: unknown): RepairResult => {
      if (isInterrupted()) throw error;
      return { goOn: false, reason: (error as Error).message };
    });
    let result: RepairResult = await look();
    if (isBetween) {
      log(`Loop ${loopId}: ${result.reason}.`);
      lookedAt = result.goOn && !isBeside ? "none" : thread ?? "none";
    } else {
      const { waitsFor } = result;
      const before = wentOn.get(waitsFor ?? "") ?? new Set();
      const signature = signatureOf(failure);
      if (!isIdle && !result.goOn && waitsFor !== undefined && !before.has(signature) && before.size < toleratedFailures) {
        wentOn.set(waitsFor, before.add(signature));
        result = { goOn: true, reason: `${result.reason}. The loop goes on meanwhile` };
      }
      if (!result.goOn && result.waitsFor !== undefined) log(`Loop ${loopId}: ${result.reason}. It waits, and goes on by itself after that.`);
      for (let missed = 0; !result.goOn && result.waitsFor !== undefined && missed <= toleratedMisses;) {
        await dependencies.sleep(reviewPollMilliseconds);
        if (isInterrupted()) return end("it was interrupted");
        if (dependencies.stopRequested(loopId)) return end("it was asked to stop");
        result = await look();
        // A night without the network is no answer to a proposal.
        missed = result.isUnknown === true ? missed + 1 : 0;
      }
      if (!result.goOn) return end(result.reason);
      log(`Loop ${loopId}: ${result.reason}.`);
    }
    if (!isBetween && dependencies.stopRequested(loopId)) return end("it was asked to stop");
    next = following;
  }
}

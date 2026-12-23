import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import { setupErrorStatus } from "../graph/run-workflow.js";
import { SetupError } from "../host/setup-error.js";
import type { LoopFailure } from "../self/failure.js";
import type { RepairResult } from "../self/self-repair.js";
import type { LoopDocument } from "./loop-document.js";

export const selfRepairOption = "--self-repair";

/** How many of the loop's last lines a repair gets. */
const keptLines = 400;

/** How a loop's process ended; null when it was killed. */
export type LoopRun = { readonly exitStatus: number | null; readonly log: readonly string[]; /** The loop it named last. */ readonly loopId: string | null };

const loopLine = /^(?:Resuming loop|Loop) (loop-[\w.-]+?)(?=[:\s])/;
/** 2: failed; 3: stopped by an error; 134: V8 ended the process, such as without memory. */
const failures: readonly (number | null)[] = [2, 3, 134];

/** Runs `npm run loop` with the arguments in a process of its own, whose output it passes on. */
export function processLoop(script: string, folder: string, write: (text: string) => void): (args: readonly string[]) => Promise<LoopRun> {
  return (args) =>
    new Promise((resolve, reject) => {
      // Ctrl+C reaches the child through the console; it stops its steps and ends by itself.
      const child = spawn(process.execPath, ["--import", "tsx", script, ...args], { cwd: folder, stdio: ["inherit", "pipe", "pipe"], windowsHide: false });
      let lines: string[] = [];
      let loopId: string | null = null;
      const keep = (added: readonly string[]) => {
        for (const line of added) loopId = loopLine.exec(line)?.[1] ?? loopId;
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
  readonly run: (args: readonly string[]) => Promise<LoopRun>;
  readonly readLoop: (loopId: string) => LoopDocument | null;
  readonly stopRequested: (loopId: string) => boolean;
  readonly repair: (failure: LoopFailure) => Promise<RepairResult>;
  readonly log: (line: string) => void;
  readonly signal?: AbortSignal;
};

/** How to go on after the loop: resume it while it is running, or start one with a failed one's options for the threads that are left. */
function nextArguments(document: LoopDocument): string[] | null {
  if (document.status === "running") return ["--resume", document.loopId];
  if (document.status !== "failed") return null;
  const { arguments: options, maxRuns, saturation, pullRequests } = document.options;
  const left = maxRuns === null ? null : maxRuns - document.iterations.length;
  if (left !== null && left <= 0) return null;
  return [
    ...options, ...(left === null ? [] : ["--max-runs", String(left)]), ...(saturation === undefined ? [] : ["--saturation", String(saturation)]),
    ...(pullRequests === true ? ["--pull-requests"] : []),
  ];
}

/**
 * Runs the loop, and after a failure lets it repair its own code and goes on with the repaired program, in a new process
 * that loads it. A loop that ended otherwise, that a person stopped, that never started or that publishes nothing ends as
 * it does without a supervisor, with its exit status.
 */
export async function superviseLoop(args: readonly string[], dependencies: SupervisorDependencies): Promise<number> {
  const { log } = dependencies;
  let next = args;
  for (;;) {
    const { exitStatus, log: lines, loopId } = await dependencies.run(next);
    const status = exitStatus ?? setupErrorStatus;
    if (exitStatus === 0) return status;
    const end = (reason: string) => {
      log(`${loopId === null ? "The loop" : `Loop ${loopId}`}: NOT repaired, ${reason}.`);
      return status;
    };
    if (dependencies.signal?.aborted === true) return end("it was interrupted");
    if (!failures.includes(exitStatus)) return end(`its process was ended (${exitStatus ?? "killed"})`);
    const document = loopId === null ? null : dependencies.readLoop(loopId);
    if (loopId === null || document === null) return end("it did not start");
    if (document.options.pullRequests !== true) return end(`it was started without --pull-requests, which ${selfRepairOption} needs`);
    const following = nextArguments(document);
    if (following === null) return end(`it ended ${document.status} and has nothing left to do`);
    if (dependencies.stopRequested(loopId)) return end("it was asked to stop");
    const result = await dependencies.repair({ loopId, exitStatus: status, log: lines });
    if (!result.goOn) return end(result.reason);
    log(`Loop ${loopId}: ${result.reason}.`);
    if (dependencies.stopRequested(loopId)) return end("it was asked to stop");
    next = following;
  }
}

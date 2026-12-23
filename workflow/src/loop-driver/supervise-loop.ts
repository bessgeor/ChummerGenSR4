import { spawn } from "node:child_process";
import { SetupError } from "../host/setup-error.js";
import type { LoopFailure } from "../self/failure.js";
import type { RepairResult } from "../self/self-repair.js";
import type { LoopDocument } from "./loop-document.js";

export const selfRepairOption = "--self-repair";

/** How many of the loop's last lines a repair gets. */
const keptLines = 400;

export type LoopRun = { readonly exitStatus: number; readonly log: readonly string[] };

/** Runs `npm run loop` with the arguments in a process of its own, whose output it passes on. */
export function processLoop(script: string, folder: string, write: (text: string) => void): (args: readonly string[]) => Promise<LoopRun> {
  return (args) =>
    new Promise((resolve, reject) => {
      // Ctrl+C reaches the child through the console; it stops its steps and ends by itself.
      const child = spawn(process.execPath, ["--import", "tsx", script, ...args], { cwd: folder, stdio: ["inherit", "pipe", "pipe"], windowsHide: false });
      let lines: string[] = [];
      let open = "";
      const add = (text: string) => {
        write(text);
        const parts = (open + text).split(/\r?\n/);
        open = parts.pop()!;
        lines = [...lines, ...parts].slice(-keptLines);
      };
      child.stdout.setEncoding("utf8").on("data", add);
      child.stderr.setEncoding("utf8").on("data", add);
      child.on("error", (error) => reject(new SetupError(`The loop could not be started: ${error.message}`)));
      child.on("close", (status) => resolve({ exitStatus: status ?? 3, log: open.length === 0 ? lines : [...lines, open] }));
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

/** How to go on after the loop: resume it while it is running, else start one with its options for the threads that are left. */
function nextArguments(document: LoopDocument): string[] | null {
  if (document.status === "running") return ["--resume", document.loopId];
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
    const { exitStatus, log: lines } = await dependencies.run(next);
    if (exitStatus === 0 || dependencies.signal?.aborted === true) return exitStatus;
    const loopId = lines.flatMap((line) => /^(?:Resuming loop|Loop) (loop-[\w.-]+?)(?=[:\s])/.exec(line)?.[1] ?? []).at(-1);
    const document = loopId === undefined ? null : dependencies.readLoop(loopId);
    if (loopId === undefined || document === null) return exitStatus;
    if (document.options.pullRequests !== true) {
      log(`Loop ${loopId}: ${selfRepairOption} does nothing for a loop without --pull-requests.`);
      return exitStatus;
    }
    if (dependencies.stopRequested(loopId)) return exitStatus;
    const result = await dependencies.repair({ loopId, exitStatus, log: lines });
    log(`Loop ${loopId}: ${result.goOn ? "goes on" : "NOT repaired, it needs a person"}; ${result.reason}`);
    if (!result.goOn || dependencies.stopRequested(loopId)) return exitStatus;
    const following = nextArguments(document);
    if (following === null) return exitStatus;
    next = following;
  }
}

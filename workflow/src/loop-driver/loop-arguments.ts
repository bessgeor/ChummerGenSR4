import { SetupError } from "../host/setup-error.js";
import { allowGoal, parseArguments, partialSuite, type Arguments } from "../options/arguments.js";
import { checkLoopId, defaultSaturation } from "./loop-document.js";

/**
 * `npm run loop`: a start with the options every thread is started with, the most threads the loop runs (null: no limit)
 * how many discoveries in a row that admit nothing end it and whether it publishes its fixes, tunings and discovered cases and takes the repository's goals in order, a resume of a loop that stopped, or a stop request for a loop.
 */
export type LoopCommand =
  | { readonly kind: "help" }
  | { readonly kind: "start"; readonly options: readonly string[]; readonly arguments: Arguments; readonly maxRuns: number | null; readonly saturation: number; readonly pullRequests: boolean; readonly goals: boolean }
  | { readonly kind: "resume"; readonly loopId: string }
  | { readonly kind: "stop"; readonly loopId: string }
  /** `--pause` or `--unpause` of a loop, or of one of its desktop lanes (`lane`). */
  | { readonly kind: "pause"; readonly loopId: string; readonly paused: boolean; readonly lane: string | null };

/** Options of `npm start` a loop does not take: every thread runs the whole workflow. */
const excluded = new Map([
  ["--only", "every thread of a loop runs the whole workflow"],
]);

/** The options that name a loop and take no other option. */
const loopOptions = new Map([
  ["--resume", "a loop keeps the options it was started with"],
  ["--stop", "a stop request names only its loop"],
] as const);

export const loopUsage = `Usage: npm run loop -- [options]
       npm run loop -- --resume <loop>
       npm run loop -- --stop <loop>
       npm run loop -- --pause <loop> | --unpause <loop> [--lane <lane>]

Runs workflow threads one after another, each started as npm start would start it with these options, and after each
an automatic tuning (npm run eval -- tune auto), which tunes only when it is due. The next thread starts when the last
one merged a fix or admitted a scenario, or the tuning activated a configuration, or when its discovery admitted nothing
but left feasible untried targets and fewer than --saturation discoveries in a row admitted nothing; a thread that did not
discover counts toward neither. With --goal or --goals, the next thread also starts while the goal is not met, until 3 threads in a
row merged no step. The loop is recorded in out/loop/<loop>/loop.json, with each thread's coverage, and
checkpointed in out/loop/checkpoints.sqlite.

  --max-runs <n>               run at most n threads (default: no limit)
  --saturation <n>             end converged after n discoveries in a row that admitted nothing, also when feasible
                               untried targets remain (default: 2)
  --goals                      work toward the goals in workflow/goals/ one after another, instead of the one --goal names:
                               before each thread the loop takes the goal that was approved first of those that wait for
                               no other, and leaves one with which it gets no further
  --pull-requests              after each thread, push every fix and tuning the loop merged and every discovery's new
                               cases that the default branch of origin lacks, open a pull request for each and merge it once CI's
                               gate passed, one after the other; uses the GitHub CLI's sign-in (default: nothing is
                               pushed)
  --self-repair                with --pull-requests or --resume: when the loop stops with a failure, look for the cause; when it is
                               in the part of the program the loop may change, repair it with a new test, have it
                               reviewed, publish it as a pull request, merge it once CI passed and go on with it
  --no-dashboard               with a start or --resume: do not serve the loop's page on http://127.0.0.1:4318/ while the loop
                               runs (npm run dashboard serves it without a loop, or on another port)
  --resume <loop>              continue a loop that stopped with a setup error or Ctrl+C, with the options it was
                               started with: the thread or tuning it was running is resumed, then the loop goes on
  --stop <loop>                ask a loop to stop: it ends stopped before its next thread or tuning, after the step
                               that is running; a paused loop once it is unpaused
  --pause <loop>               pause the loop: running jobs and captures finish, and nothing new starts until --unpause
  --unpause <loop>             go on with the paused loop
  --lane <lane>                with --pause or --unpause: pause or unpause only this desktop lane of the profile, which
                               takes no new capture while paused
  --help
  Every other option is an option of npm start (see npm start -- --help) and is given to every thread; --only is not
  taken.

Exit status: 0 converged (a thread and the tuning after it changed nothing, and its discovery left no feasible untried
target or was the --saturation-th in a row to admit nothing), limit or stopped (also for --stop), 2 failed
(a thread exited with 2 or a tuning's job failed), 3 setup error: a loop that started stays running and resumes with
--resume; a refused --resume or --stop changes nothing. --pause and --unpause exit with 0 once the control file
(out/loop/<loop>/control.json) is written.`;

function positiveInteger(option: string, text: string | undefined): number {
  if (text === undefined || text.startsWith("--")) throw new SetupError(`Option '${option}' needs a value.`);
  if (!/^[1-9][0-9]*$/.test(text) || !Number.isSafeInteger(Number(text))) throw new SetupError(`${option} must be a positive integer, got '${text}'.`);
  return Number(text);
}

function value(args: readonly string[], index: number, option: string): string {
  const text = args[index];
  if (text === undefined || text.startsWith("--")) throw new SetupError(`Option '${option}' needs a value.`);
  return text;
}

/** `--pause <loop>` or `--unpause <loop>`, with `--lane <lane>` at most, and nothing else. */
function parsePause(args: readonly string[]): LoopCommand {
  let pause: { loopId: string; paused: boolean } | null = null;
  let lane: string | null = null;
  for (let index = 0; index < args.length; index++) {
    const option = args[index]!;
    if (option === "--pause" || option === "--unpause") {
      if (pause !== null) throw new SetupError("Give one --pause or --unpause.");
      pause = { loopId: value(args, ++index, option), paused: option === "--pause" };
    } else if (option === "--lane") {
      if (lane !== null) throw new SetupError("Give --lane once.");
      lane = value(args, ++index, option);
    } else {
      throw new SetupError(`--pause and --unpause take only --lane, not ${option}.`);
    }
  }
  if (pause === null) throw new SetupError("--lane goes with --pause or --unpause.");
  return { kind: "pause", ...pause, lane };
}

/** Parses `npm run loop`'s command line; an unknown or excluded option and a missing or invalid value are setup errors. */
export function parseLoopArguments(args: readonly string[]): LoopCommand {
  if (args.includes("--help") || args.includes("-h")) return { kind: "help" };
  if (args.some((option) => option === "--pause" || option === "--unpause" || option === "--lane")) return parsePause(args);
  for (const [option, reason] of loopOptions) {
    const index = args.indexOf(option);
    if (index === -1) continue;
    const loopId = value(args, index + 1, option);
    if (args.length !== 2) throw new SetupError(`${option} takes no other options: ${reason}.`);
    return { kind: option === "--resume" ? "resume" : "stop", loopId: checkLoopId(loopId) };
  }
  const options: string[] = [];
  let runs: number | null = null;
  let saturation: number | null = null;
  let pullRequests = false;
  let goals = false;
  for (let index = 0; index < args.length; index++) {
    const option = args[index]!;
    const reason = excluded.get(option);
    if (reason !== undefined) throw new SetupError(`npm run loop does not take ${option}: ${reason}.`);
    if (option === "--pull-requests") {
      pullRequests = true;
      continue;
    }
    if (option === "--goals") {
      goals = true;
      continue;
    }
    if (option === "--max-runs" || option === "--saturation") {
      const count = positiveInteger(option, args[++index]);
      if (option === "--max-runs") runs = count;
      else saturation = count;
      continue;
    }
    options.push(option);
  }
  const command = parseArguments(options, "npm run loop -- --help");
  if (command.kind !== "start") throw new Error(`The options ${options.join(" ")} did not parse as a start.`);
  if (goals) {
    if (command.arguments.goal !== null) throw new SetupError("Give --goal or --goals: the loop works toward one goal, or takes the repository's in order.");
    allowGoal("--goals", command.arguments);
    const partial = partialSuite(command.arguments);
    if (partial.length > 0) throw new SetupError(`--goals needs every case and discovery, since a goal can be one of coverage: leave out ${partial.join(", ")}.`);
  }
  return { kind: "start", options, arguments: command.arguments, maxRuns: runs, saturation: saturation ?? defaultSaturation, pullRequests, goals };
}

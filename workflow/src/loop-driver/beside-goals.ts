import type { LoopDocument } from "./loop-document.js";
import { handOverStatus } from "./run-loop.js";
import type { LoopRun } from "./supervise-loop.js";

/** Marks a loop that runs beside another; its value is the thread that ended last, or `none`. */
export const besideOption = "--beside";

export type BesideGoalsDependencies = {
  readonly readLoop: (loopId: string) => LoopDocument | null;
  readonly stopRequested: (loopId: string) => boolean;
  /** The goals to work on beside the loop, which works on `current`. */
  readonly goals: (current: string | null) => readonly string[];
  readonly claim: (goal: string) => void;
  /** Takes back a claim for which nothing was done yet. */
  readonly unclaim: (goal: string) => void;
  /** Whether the goal was claimed before. */
  readonly isClaimed: (goal: string) => boolean;
  /** Makes the goal's folder ready with what the default branch has, while nothing runs in it. */
  readonly prepare: (goal: string) => Promise<void>;
  /** The newest loop in the goal's folder. */
  readonly newest: (goal: string) => LoopDocument | null;
  readonly run: (goal: string, args: readonly string[]) => Promise<LoopRun>;
  /** Has the newest loop of the goal's folder stop and pause as the loop does. */
  readonly follow: (goal: string, loop: { readonly isStopped: boolean; readonly isPaused: boolean }) => void;
  readonly isPaused: (loopId: string) => boolean;
  /** Why the machine or the subscription has nothing to spare for one more goal now, or null. */
  readonly heldBack: () => string | null;
  readonly sleep: (milliseconds: number) => Promise<void>;
  readonly log: (line: string) => void;
  readonly signal?: AbortSignal;
};

export const goalPollMilliseconds = 10 * 60_000;
const followPollMilliseconds = 5_000;
/** How long a goal rests after a failure, and after how many in a row it is left alone. */
const restMilliseconds = 60 * 60_000;
const toleratedFailures = 3;

/** The options of a new loop for one goal, from those of the loop beside it. */
export function goalArguments(goal: string, { options }: LoopDocument): string[] {
  const { arguments: given, saturation } = options;
  return [
    ...given,
    // Every discovery writes the one registry of cases, which is the loop's.
    "--no-discovery",
    "--goal",
    goal,
    ...(saturation === undefined ? [] : ["--saturation", String(saturation)]),
    "--pull-requests",
  ];
}

/**
 * The loops beside the loop, one for each further goal that is ready, each in a folder of its own.
 * Between two of its threads such a loop ends its process, and its folder takes in what was merged.
 */
export class BesideGoals {
  private readonly running = new Map<string, Promise<void>>();
  /** The goals that this process tries no more. */
  private readonly left = new Set<string>();
  private loopId: string | null = null;
  private polls: NodeJS.Timeout[] = [];
  private isEnding = false;
  private isHeld = false;

  constructor(private readonly dependencies: BesideGoalsDependencies) {}

  get isBusy(): boolean {
    return this.running.size > 0;
  }

  /** Looks for goals now and then until `unwatch`. */
  watch(loopId: string): void {
    this.unwatch();
    this.loopId = loopId;
    this.polls = [setInterval(() => this.look(), goalPollMilliseconds)];
    this.look();
  }

  unwatch(): void {
    for (const poll of this.polls) clearInterval(poll);
    this.polls = [];
  }

  /** Starts a loop for every goal that may have one and has none. */
  look(): void {
    const { readLoop, goals, isClaimed, claim, unclaim, heldBack, log } = this.dependencies;
    const loopId = this.loopId;
    if (loopId === null || this.isStopping()) return;
    try {
      const document = readLoop(loopId);
      const { options } = document ?? {};
      if (options?.goals !== true || options.pullRequests !== true) return;
      const current = currentThread(document);
      // Between two threads the loop itself chooses a goal.
      if (current === null || current.goal == null) return;
      for (const goal of goals(current.goal)) {
        if (this.running.has(goal) || this.left.has(goal)) continue;
        const held = heldBack();
        if (held !== null && !this.isHeld) {
          log(`Goal ${goal}: not started beside the loop, ${held}.`);
        }
        this.isHeld = held !== null;
        if (this.isHeld) return;
        const isNew = !isClaimed(goal);
        claim(goal);
        // The loop looks at the claims when it chooses; one it chose meanwhile stays its own.
        if (isNew && currentThread(readLoop(loopId))?.thread !== current.thread) {
          return unclaim(goal);
        }
        log(`Goal ${goal}: worked on beside loop ${loopId}, in a folder of its own.`);
        this.start(goal, document!);
      }
    } catch (error) {
      log(`Loop ${loopId}: no goal was started beside it, ${(error as Error).message}`);
    }
  }

  /** Waits for every loop beside the loop. */
  async ended(): Promise<void> {
    while (this.isBusy) await Promise.all(this.running.values());
  }

  /** Has the loops end with the threads they run, and waits for that. */
  async end(): Promise<void> {
    this.unwatch();
    this.isEnding = true;
    if (this.isBusy) this.dependencies.log("The loops of the other goals end with their threads.");
    await this.ended();
  }

  private async rest(): Promise<void> {
    for (let left = restMilliseconds; left > 0 && !this.isStopping(); left -= followPollMilliseconds) {
      await this.dependencies.sleep(followPollMilliseconds);
    }
  }

  private isStopping(): boolean {
    const { signal, stopRequested } = this.dependencies;
    if (this.isEnding || signal?.aborted === true) return true;
    return this.loopId !== null && stopRequested(this.loopId);
  }

  private start(goal: string, beside: LoopDocument): void {
    const { log } = this.dependencies;
    const follow = setInterval(() => this.follow(goal), followPollMilliseconds);
    const work = this.work(goal, beside)
      .catch((error: unknown) => `it stopped: ${(error as Error).message}`)
      .then((reason) => {
        clearInterval(follow);
        this.running.delete(goal);
        this.left.add(goal);
        log(`Goal ${goal}: ${reason}.`);
      });
    this.running.set(goal, work);
  }

  private follow(goal: string): void {
    const { follow, isPaused, log } = this.dependencies;
    try {
      const isPausedNow = this.loopId !== null && isPaused(this.loopId);
      follow(goal, { isStopped: this.isStopping(), isPaused: isPausedNow });
    } catch (error) {
      log(`Goal ${goal}: its loop could not follow the loop, ${(error as Error).message}`);
    }
  }

  /** Runs the goal's loop to its end, a thread at a time, and returns how it ended. */
  private async work(goal: string, beside: LoopDocument): Promise<string> {
    const { prepare, newest, run, log } = this.dependencies;
    for (let failures = 0; !this.isStopping(); ) {
      let problem: string;
      try {
        await prepare(goal);
        const last = newest(goal);
        if (last?.status === "converged") return "its loop had ended; nothing more is tried";
        const args =
          last?.status === "running"
            ? ["--resume", last.loopId]
            : goalArguments(goal, beside);
        const thread = last?.status === "running" ? last.iterations.at(-1)?.thread : undefined;
        const { exitStatus } = await run(goal, [...args, besideOption, thread ?? "none"]);
        if (exitStatus === handOverStatus) {
          failures = 0;
          continue;
        }
        if (exitStatus === 0) {
          const reasons = newest(goal)?.iterations.at(-1)?.decision?.reasons ?? [];
          return `its loop ended${reasons.length === 0 ? "" : `, ${reasons.join("; ")}`}`;
        }
        problem = `its loop ended with ${exitStatus ?? "a signal"}`;
      } catch (error) {
        problem = (error as Error).message;
      }
      if (this.isStopping()) break;
      failures++;
      if (failures === toleratedFailures) {
        return `${problem}, for the ${failures}rd time in a row; a person has to look`;
      }
      log(`Goal ${goal}: ${problem}. It is tried again in an hour.`);
      await this.rest();
    }
    return "it ends with the loop beside it";
  }
}

/** The thread that the loop runs now, or null between two. */
function currentThread(document: LoopDocument | null) {
  const last = document?.iterations.at(-1);
  if (document?.status !== "running" || last === undefined || last.endedUtc !== null) return null;
  return last;
}

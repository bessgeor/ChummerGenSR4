import type { Sleep } from "../diagnosis/quota-waiter.js";
import { delay } from "../host/desktop-lane.js";
import { SetupError } from "../host/setup-error.js";
import { readControl } from "../loop/loop-control.js";
import type { RunNode } from "../self/self-checks.js";
import type { RepairResult } from "../self/self-repair.js";
import type { LoopDocument } from "./loop-document.js";

/** The kinds of work beside a thread, in the order they are looked for. */
export type BesideKind = "ability" | "tool" | "retro" | "ahead";

export type BesideJob = {
  readonly kind: BesideKind;
  /** What is due, for the log. */
  readonly reason: string;
  readonly run: (signal: AbortSignal) => Promise<BesideResult>;
};

/** What came of the job; one that something else cut short is not tried again at once. */
export type BesideResult = Pick<RepairResult, "reason" | "isCutShort" | "awaitsProgram">;

/** The thread that ended last, and whether an earlier loop ran it, as this one has ended none yet. */
export type LastThread = { readonly thread: string; readonly isEarlier: boolean };

export type BesideDependencies = {
  readonly readLoop: (loopId: string) => LoopDocument | null;
  readonly stopRequested: (loopId: string) => boolean;
  /** The thread of the loops before this one that ended last, or null. */
  readonly earlierThread: (loopId: string) => string | null;
  /** What could be done while a thread of the loop runs, or null; not of the kinds that can do nothing before it ended. */
  readonly due: (loopId: string, last: LastThread, awaiting: ReadonlySet<BesideKind>) => BesideJob | null;
  /** Why the machine or the subscription has nothing to spare for it now, or null. */
  readonly heldBack: (loopId: string) => string | null;
  readonly log: (line: string) => void;
  readonly now?: () => number;
};

/** How often the loop looks for work beside its thread. */
export const besidePollMilliseconds = 10 * 60_000;
/** How long after work that something else cut short it does not look. */
export const besideRestMilliseconds = 60 * 60_000;

/** The one job that may run beside the loop's threads. It outlives a thread, and never the loop's supervisor. */
export class BesideRound {
  private job: Promise<void> | null = null;
  private readonly ending = new AbortController();
  private timer: NodeJS.Timeout | null = null;
  private restsUntil = 0;
  private isHeld = false;
  /** The kinds of work that wait for the program to be taken in, which happens once `after` is not the last thread any more. */
  private awaiting: { readonly after: string; readonly kinds: Set<BesideKind> } | null = null;

  constructor(private readonly dependencies: BesideDependencies) {}

  get isBusy(): boolean {
    return this.job !== null;
  }

  /** Looks for work now and then until `unwatch`. */
  watch(loopId: string): void {
    this.unwatch();
    this.timer = setInterval(() => this.look(loopId), besidePollMilliseconds);
    this.look(loopId);
  }

  unwatch(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  /** Whether work may start beside the loop's threads, or does run there; why not is said when it begins. */
  mayRun(loopId: string): boolean {
    if (this.isBusy) return true;
    let held: string | null;
    try {
      held = this.dependencies.heldBack(loopId);
    } catch (error) {
      held = (error as Error).message;
    }
    if (held !== null && !this.isHeld) this.dependencies.log(`Loop ${loopId}: nothing starts beside its threads, ${held}.`);
    this.isHeld = held !== null;
    return held === null;
  }

  /** Starts the job when there is work for it and nothing speaks against it. */
  look(loopId: string): void {
    const { readLoop, stopRequested, earlierThread, due, log } = this.dependencies;
    if (this.isBusy) return;
    try {
      if (this.now() < this.restsUntil || stopRequested(loopId)) return;
      const document = readLoop(loopId);
      if (document?.status !== "running" || document.options.pullRequests !== true) return;
      const own = document.iterations.filter((item) => item.endedUtc !== null).at(-1)?.thread;
      const thread = own ?? earlierThread(loopId);
      if (thread === null) return;
      if (this.awaiting?.after !== thread) this.awaiting = { after: thread, kinds: new Set() };
      const job = due(loopId, { thread, isEarlier: own === undefined }, this.awaiting.kinds);
      if (job === null || !this.mayRun(loopId)) return;
      log(`Loop ${loopId}: beside its thread, ${job.reason}.`);
      this.start(loopId, job);
    } catch (error) {
      log(`Loop ${loopId}: no work was found beside its thread, ${(error as Error).message}`);
    }
  }

  /** Waits for the job to end. */
  async ended(): Promise<void> {
    await this.job;
  }

  /** Ends the job: after a stop request with the step it is at, else at once. What it left is taken up by the next one. */
  async end(isStopRequested: boolean): Promise<void> {
    this.unwatch();
    if (this.job !== null && isStopRequested) this.dependencies.log("The work beside the loop's threads ends with its current step.");
    if (!isStopRequested) this.ending.abort();
    await this.job;
  }

  private now(): number {
    return (this.dependencies.now ?? Date.now)();
  }

  private start(loopId: string, job: BesideJob): void {
    const { log } = this.dependencies;
    const { kinds } = this.awaiting!;
    this.job = job.run(this.ending.signal)
      .catch((error: unknown): BesideResult => ({ reason: (error as Error).message, isCutShort: true }))
      .then((result) => {
        if (result.awaitsProgram === true) kinds.add(job.kind);
        if (result.isCutShort === true) this.restsUntil = this.now() + besideRestMilliseconds;
        log(`Loop ${loopId}: the work beside its threads ended, ${result.reason}.`);
        this.job = null;
      });
  }
}

const pausePollMilliseconds = 5_000;

/** What each model job beside a thread waits for: a paused loop to go on. After a stop request none starts. */
export function jobsPauseWithLoop(loopFolder: string, stopRequested: () => boolean, signal: AbortSignal, pollMilliseconds = pausePollMilliseconds): () => Promise<void> {
  const unpaused = unpausedLoop(loopFolder, stopRequested, signal, pollMilliseconds);
  return async () => {
    await unpaused();
    if (stopRequested()) throw new SetupError("the loop was asked to stop");
  };
}

/** The sleep of a wait for a usage limit in work on the program: a stop request ends it, and the work with it. */
export function sleepUnlessStopped(stopRequested: () => boolean, pollMilliseconds = pausePollMilliseconds): Sleep {
  return async (milliseconds, signal) => {
    for (let left = milliseconds; left > 0; left -= pollMilliseconds) {
      if (stopRequested()) throw new SetupError("the loop was asked to stop");
      await delay(Math.min(left, pollMilliseconds), signal);
    }
  };
}

/** Waits while the loop is paused and not asked to stop. */
function unpausedLoop(loopFolder: string, stopRequested: () => boolean, signal: AbortSignal, pollMilliseconds: number): () => Promise<void> {
  return async () => {
    while (!stopRequested() && readControl(loopFolder).paused) await delay(pollMilliseconds, signal);
  };
}

/** Lets the work beside a thread pause with the loop: no further job or build starts meanwhile, and after a stop request no job at all. */
export function pausesWithLoop(loopFolder: string, stopRequested: () => boolean, node: RunNode, signal: AbortSignal, pollMilliseconds = pausePollMilliseconds): { readonly node: RunNode; readonly beforeJob: () => Promise<void> } {
  const unpaused = unpausedLoop(loopFolder, stopRequested, signal, pollMilliseconds);
  return {
    node: async (...run) => {
      await unpaused();
      return node(...run);
    },
    beforeJob: jobsPauseWithLoop(loopFolder, stopRequested, signal, pollMilliseconds),
  };
}

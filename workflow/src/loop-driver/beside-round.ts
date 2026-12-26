import { delay } from "../host/desktop-lane.js";
import { SetupError } from "../host/setup-error.js";
import { readControl } from "../loop/loop-control.js";
import type { AbilityRequest } from "../self/develop-ability.js";
import type { RunNode } from "../self/self-checks.js";
import type { RepairResult } from "../self/self-repair.js";
import type { LoopDocument } from "./loop-document.js";

export type BesideDependencies = {
  readonly readLoop: (loopId: string) => LoopDocument | null;
  readonly stopRequested: (loopId: string) => boolean;
  /** What could be worked on while the loop's next thread runs, or null; `thread` ended last. */
  readonly due: (loopId: string, thread: string) => string | null;
  /** Why the machine or the subscription has nothing to spare for it now, or null. */
  readonly heldBack: (loopId: string) => string | null;
  readonly develop: (request: AbilityRequest, signal: AbortSignal) => Promise<RepairResult>;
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
    const { readLoop, stopRequested, due, log } = this.dependencies;
    if (this.isBusy) return;
    try {
      if (this.now() < this.restsUntil || stopRequested(loopId)) return;
      const document = readLoop(loopId);
      if (document?.status !== "running" || document.options.pullRequests !== true) return;
      const thread = document.iterations.filter((item) => item.endedUtc !== null).at(-1)?.thread;
      if (thread === undefined) return;
      const reason = due(loopId, thread);
      if (reason === null || !this.mayRun(loopId)) return;
      log(`Loop ${loopId}: beside its thread, ${reason}.`);
      this.start({ loopId, thread, isIdle: false, only: "beside" });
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

  private start(request: AbilityRequest): void {
    const { develop, log } = this.dependencies;
    this.job = develop(request, this.ending.signal)
      .catch((error: unknown): RepairResult => ({ goOn: false, reason: (error as Error).message, isCutShort: true }))
      .then((result) => {
        if (result.isCutShort === true) this.restsUntil = this.now() + besideRestMilliseconds;
        log(`Loop ${request.loopId}: the work beside its threads ended, ${result.reason}.`);
        this.job = null;
      });
  }
}

const pausePollMilliseconds = 5_000;

/** Lets the work beside a thread pause with the loop: no further job or build starts meanwhile, and after a stop request no job at all. */
export function pausesWithLoop(loopFolder: string, stopRequested: () => boolean, node: RunNode, signal: AbortSignal, pollMilliseconds = pausePollMilliseconds): { readonly node: RunNode; readonly beforeJob: () => Promise<void> } {
  const unpaused = async () => {
    while (!stopRequested() && readControl(loopFolder).paused) await delay(pollMilliseconds, signal);
  };
  return {
    node: async (...run) => {
      await unpaused();
      return node(...run);
    },
    beforeJob: async () => {
      await unpaused();
      if (stopRequested()) throw new SetupError("the loop was asked to stop");
    },
  };
}

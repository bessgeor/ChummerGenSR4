import { freemem, totalmem } from "node:os";
import { SetupError } from "./setup-error.js";

/** When new work waits for memory: below `minFreeMegabytes` of free physical memory, checked every `pollSeconds`. */
export type MemoryGateSettings = { readonly minFreeMegabytes: number; readonly pollSeconds: number };

/** Hold new work below 4 GB free, and check again every 15 seconds. */
export const defaultMemoryGateSettings: MemoryGateSettings = { minFreeMegabytes: 4096, pollSeconds: 15 };

/** How often a waiter says again that it still waits. */
const reminderMilliseconds = 5 * 60_000;

/** The largest share of the machine's memory the threshold may ask to be free; more might never be met. */
const maximumShare = 0.5;

const megabyte = 1024 * 1024;

class Stopped extends Error {}

function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new Stopped());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      clearTimeout(timer);
      reject(new Stopped());
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

/** Rejects with a stop when `signal` aborts; `cancel` removes the listener. */
function stoppedBy(signal: AbortSignal | undefined): { readonly promise: Promise<never>; readonly cancel: () => void } {
  if (signal === undefined) return { promise: new Promise<never>(() => undefined), cancel: () => undefined };
  const abort = () => reject(new Stopped());
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<never>((_resolve, rejectWith) => {
    reject = rejectWith;
  });
  promise.catch(() => undefined);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return { promise, cancel: () => signal.removeEventListener("abort", abort) };
}

/** What a waiter may be told while it waits: its run's stop, and whether it is still wanted at all. */
export type MemoryWait = {
  readonly signal?: AbortSignal | undefined;
  /** Asked at every check; true ends the wait at once, so work that will not start anyway does not wait for memory. */
  readonly giveUp?: (() => boolean) | undefined;
};

/**
 * Holds new work while the machine's free memory is short, and lets it start again once it recovered. Work that
 * already runs is never stopped. After a hold, waiters start one at a time, a poll apart, so the memory the first one
 * takes shows before the next one looks; work that arrives while nobody waits and memory is enough starts at once.
 */
export class MemoryGate {
  /** The threshold in use: the profile's, or half the machine's memory when the profile asks for more. */
  readonly minFreeMegabytes: number;
  private queue: Promise<void> = Promise.resolve();
  private waiting = 0;
  /** Until when new work waits its turn: a waiter that got through after a hold leaves a poll of space behind it. */
  private spacedUntil = 0;

  constructor(
    readonly settings: MemoryGateSettings,
    private readonly log: (line: string) => void,
    private readonly freeBytes: () => number = freemem,
    private readonly pause: (milliseconds: number, signal?: AbortSignal) => Promise<void> = sleep,
    private readonly now: () => number = Date.now,
    totalBytes: number = totalmem(),
  ) {
    const ceiling = Math.floor((totalBytes / megabyte) * maximumShare);
    this.minFreeMegabytes = Math.min(settings.minFreeMegabytes, ceiling);
    if (this.minFreeMegabytes < settings.minFreeMegabytes) {
      log(`Memory gate: ${settings.minFreeMegabytes} MB free is more than half of this machine's memory and might never be met; new work waits below ${ceiling} MB instead.`);
    }
  }

  /** A gate that never holds anything. */
  static open(): MemoryGate {
    return new MemoryGate({ minFreeMegabytes: 0, pollSeconds: 1 }, () => undefined, () => 0, sleep, Date.now, Number.MAX_SAFE_INTEGER);
  }

  private freeMegabytes(): number {
    return Math.floor(this.freeBytes() / megabyte);
  }

  private enough(): boolean {
    return this.minFreeMegabytes <= 0 || this.freeMegabytes() >= this.minFreeMegabytes;
  }

  /** Why work that can as well start later does not start now, or null. */
  shortage(): string | null {
    return this.waiting === 0 && this.enough() ? null : `${this.freeMegabytes()} MB of memory are free, and new work needs ${this.minFreeMegabytes} MB`;
  }

  /** Waits until `label` may start; a stop of its run ends the wait with a setup error, also while it waits behind others. */
  async wait(label: string, options: MemoryWait = {}): Promise<void> {
    const stopped = () => new SetupError(`${label}: not started because the run was stopped while it waited for memory.`);
    if (options.signal?.aborted === true) throw stopped();
    if (this.waiting === 0 && this.now() >= this.spacedUntil && this.enough()) return;
    this.waiting++;
    const turn = this.queue.then(() => this.waitAlone(label, options));
    // A waiter that was stopped or gave up does not hold up the ones behind it.
    this.queue = turn.then(() => undefined, () => undefined);
    const stop = stoppedBy(options.signal);
    try {
      await Promise.race([turn, stop.promise]);
    } catch (error) {
      if (error instanceof Stopped) throw stopped();
      throw error;
    } finally {
      stop.cancel();
      this.waiting--;
    }
  }

  /** Waits alone at the head of the queue, after the space the waiter before it left. */
  private async waitAlone(label: string, options: MemoryWait): Promise<void> {
    const poll = this.settings.pollSeconds * 1000;
    const aborted = () => options.signal?.aborted === true;
    if (aborted()) throw new Stopped();
    // The memory the waiter before took shows before this one looks.
    if (this.now() < this.spacedUntil) await this.pause(this.spacedUntil - this.now(), options.signal);
    let held = false;
    let reminded = this.now();
    while (true) {
      if (aborted()) throw new Stopped();
      if (options.giveUp?.() === true) return;
      if (this.enough()) break;
      if (!held) {
        this.log(`${label}: waiting for memory: ${this.freeMegabytes()} MB free, below the ${this.minFreeMegabytes} MB new work needs; running work goes on.`);
        held = true;
      } else if (this.now() - reminded >= reminderMilliseconds) {
        this.log(`${label}: still waiting for memory: ${this.freeMegabytes()} MB free, below ${this.minFreeMegabytes} MB.`);
        reminded = this.now();
      }
      await this.pause(poll, options.signal);
    }
    if (held) this.log(`${label}: memory recovered (${this.freeMegabytes()} MB free); starting.`);
    // Every waiter that queued leaves a poll of space, so a line of waiters after a hold starts one poll apart.
    this.spacedUntil = this.now() + poll;
  }
}

let shared: MemoryGate | null = null;

/**
 * This process's memory gate, so model jobs, builds and captures all wait at one gate: made from the profile's
 * `memory` settings the first time it is asked for, and the same gate after that. Each process has its own gate, so
 * two workflow processes on one machine do not wait for each other.
 */
export function processMemoryGate(settings: { readonly minFreeMegabytes?: number | undefined; readonly pollSeconds?: number | undefined } | undefined,
  log: (line: string) => void): MemoryGate {
  shared ??= new MemoryGate({
    minFreeMegabytes: settings?.minFreeMegabytes ?? defaultMemoryGateSettings.minFreeMegabytes,
    pollSeconds: settings?.pollSeconds ?? defaultMemoryGateSettings.pollSeconds,
  }, log);
  return shared;
}

/** Forgets this process's gate, so the next composition makes a new one; for tests. */
export function resetProcessMemoryGate(): void {
  shared = null;
}

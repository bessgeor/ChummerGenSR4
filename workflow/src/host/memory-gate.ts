import { freemem } from "node:os";
import { SetupError } from "./setup-error.js";

/** When new work waits for memory: below `minFreeMegabytes` of free physical memory, checked every `pollSeconds`. */
export type MemoryGateSettings = { readonly minFreeMegabytes: number; readonly pollSeconds: number };

/** Hold new work below 4 GB free, and check again every 15 seconds. */
export const defaultMemoryGateSettings: MemoryGateSettings = { minFreeMegabytes: 4096, pollSeconds: 15 };

const megabyte = 1024 * 1024;

function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new SetupError("stopped while waiting for memory"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      clearTimeout(timer);
      reject(new SetupError("stopped while waiting for memory"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

/**
 * Holds new work while the machine's free memory is short, and lets it start again once it recovered. Work that
 * already runs is never stopped. Waiters start one at a time, a poll apart, so the memory the first one takes shows
 * before the next one decides; work that arrives while nobody waits and memory is enough starts at once.
 */
export class MemoryGate {
  private queue: Promise<void> = Promise.resolve();
  private waiting = 0;

  constructor(
    readonly settings: MemoryGateSettings,
    private readonly log: (line: string) => void,
    private readonly freeBytes: () => number = freemem,
    private readonly pause: (milliseconds: number, signal?: AbortSignal) => Promise<void> = sleep,
  ) {}

  /** A gate that never holds anything. */
  static open(): MemoryGate {
    return new MemoryGate({ minFreeMegabytes: 0, pollSeconds: 1 }, () => undefined);
  }

  private freeMegabytes(): number {
    return Math.floor(this.freeBytes() / megabyte);
  }

  private enough(): boolean {
    return this.settings.minFreeMegabytes <= 0 || this.freeMegabytes() >= this.settings.minFreeMegabytes;
  }

  /** Waits until `label` may start; a stopped run's signal ends the wait with a setup error. */
  async wait(label: string, signal?: AbortSignal): Promise<void> {
    if (this.waiting === 0 && this.enough()) return;
    this.waiting++;
    const turn = this.queue.then(() => this.waitAlone(label, signal));
    // A waiter that was stopped must not stop the ones behind it.
    this.queue = turn.catch(() => undefined);
    try {
      await turn;
    } catch (error) {
      if (error instanceof SetupError) throw new SetupError(`${label}: not started because the run was stopped while it waited for memory.`);
      throw error;
    } finally {
      this.waiting--;
    }
  }

  private async waitAlone(label: string, signal?: AbortSignal): Promise<void> {
    const poll = this.settings.pollSeconds * 1000;
    let held = false;
    while (!this.enough()) {
      if (!held) {
        this.log(`${label}: waiting for memory: ${this.freeMegabytes()} MB free, below the ${this.settings.minFreeMegabytes} MB new work needs; running work goes on.`);
        held = true;
      }
      await this.pause(poll, signal);
    }
    if (held) this.log(`${label}: memory recovered (${this.freeMegabytes()} MB free); starting.`);
    // The next waiter looks again only after this one had a poll to take its memory.
    if (this.waiting > 1) await this.pause(poll, signal).catch(() => undefined);
  }
}

let shared: MemoryGate | null = null;

/**
 * This process's memory gate, so model jobs, builds and captures all wait at one gate: made from the profile's
 * `memory` settings the first time it is asked for, and the same gate after that.
 */
export function processMemoryGate(settings: { readonly minFreeMegabytes?: number | undefined; readonly pollSeconds?: number | undefined } | undefined,
  log: (line: string) => void): MemoryGate {
  shared ??= new MemoryGate({
    minFreeMegabytes: settings?.minFreeMegabytes ?? defaultMemoryGateSettings.minFreeMegabytes,
    pollSeconds: settings?.pollSeconds ?? defaultMemoryGateSettings.pollSeconds,
  }, log);
  return shared;
}

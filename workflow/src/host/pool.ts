import { MemoryGate, type MemoryWait } from "./memory-gate.js";
import type { SharedSlots } from "./shared-slots.js";

/**
 * A counting semaphore for child processes or model jobs; with `slots`, the processes of this machine share the places.
 * Work that got its place still waits for the memory gate before it starts, holding its place, so nothing starts while
 * free memory is short.
 */
export class Pool {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(readonly size: number, name: string, readonly memory: MemoryGate = MemoryGate.open(), private readonly slots?: SharedSlots) {
    if (!Number.isInteger(size) || size < 1) {
      throw new RangeError(`The ${name} size must be a positive integer, got ${size}.`);
    }
  }

  async run<T>(work: () => Promise<T>, gate: { readonly label: string } & MemoryWait = { label: "Work" }): Promise<T> {
    if (this.active >= this.size) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active++;
    }
    let release: (() => void) | undefined;
    try {
      release = await this.slots?.acquire(this.size, gate.label, gate);
      await this.memory.wait(gate.label, gate);
      return await work();
    } finally {
      release?.();
      const next = this.waiting.shift();
      if (next === undefined) {
        this.active--;
      } else {
        // The slot passes straight to the next waiter, so the count stays the same.
        next();
      }
    }
  }
}

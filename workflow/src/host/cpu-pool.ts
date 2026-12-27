import { cpus } from "node:os";
import { MemoryGate } from "./memory-gate.js";
import { Pool } from "./pool.js";
import type { SharedSlots } from "./shared-slots.js";

/** Half the logical processors, at least 1 and at most 4. */
export function defaultCpuPoolSize(logicalProcessors: number = cpus().length): number {
  return Math.min(4, Math.max(1, Math.floor(logicalProcessors / 2)));
}

/** The pool for CPU-bound child processes. */
export class CpuPool extends Pool {
  constructor(size: number, memory: MemoryGate = MemoryGate.open(), slots?: SharedSlots) {
    super(size, "CPU pool", memory, slots);
  }
}

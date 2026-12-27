import type { RunOptions } from "./run-options.js";

/** The goal a thread's jobs work for, as their records name it; null for none. */
export function goalName(options: Pick<RunOptions, "goal">): string | null {
  return options.goal?.file.name ?? null;
}

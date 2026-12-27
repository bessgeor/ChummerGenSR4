import type { Arguments } from "../options/arguments.js";
import type { Iteration, LoopProgress } from "./loop-document.js";

/** The first ready goal that the loop has not left, or null: what a loop with `--goals` works on. */
export function nextGoal(document: LoopProgress, ready: readonly string[]): string | null {
  const left = new Set(document.iterations.map((iteration) => iteration.decision?.left));
  return ready.find((name) => !left.has(name)) ?? null;
}

/** The arguments of an iteration's thread: the loop's, with the goal the loop chose for it. */
export function threadArguments(args: Arguments, { goal }: Pick<Iteration, "goal">): Arguments {
  return goal === undefined ? args : { ...args, goal };
}

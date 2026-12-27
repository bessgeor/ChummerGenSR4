import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CoverageGoalSchema, readGoalFile, type CoverageGoal } from "../goal/goal-file.js";
import { sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import type { CoverageMeasure, Items } from "./coverage-measure.js";

function matcher(named: Items): (name: string) => boolean {
  if (typeof named !== "string") {
    const names = new Set(named);
    return (name) => names.has(name);
  }
  const expression = new RegExp(named);
  return (name) => expression.test(name);
}

/** The measures whose items an exception can name; a message goes with the actions that show it. */
export type ExceptedMeasure = "controls" | "actions" | "tooltips" | "methods" | "properties";

/** The items of one measure that the goal leaves out, by the reason, and whether it left one out. */
export class Exceptions {
  readonly found: ReadonlyMap<string, string[]>;
  private readonly named: readonly {
    readonly reason: string;
    readonly has: (name: string) => boolean;
  }[];

  constructor(from: Pick<CoverageMeasure, "exceptions">, measure: ExceptedMeasure) {
    this.named = from.exceptions.flatMap((item) => {
      const named = item[measure];
      return named === undefined ? [] : [{ reason: item.reason, has: matcher(named) }];
    });
    this.found = new Map(this.named.map((item) => [item.reason, []]));
  }

  /** Why the goal leaves the item out, which is then listed under the reason, or null. */
  take(name: string): string | null {
    const why = this.named.find((item) => item.has(name));
    if (why !== undefined) this.found.get(why.reason)!.push(name);
    return why?.reason ?? null;
  }
}

export function readCoverageGoal(repositoryRoot: string, name: string): CoverageGoal {
  return readGoalFile(repositoryRoot, name, CoverageGoalSchema);
}

/** Where the runs that count methods, and a goal once it was met, are kept between threads. */
export function coverageFolder(workflowFolder: string): string {
  return join(workflowFolder, "coverage");
}

export const MetSchema = z.strictObject({
  goalSha256: z.string(),
  thread: z.string(),
  metUtc: z.string(),
});

export function coverageGoalSha256(goal: CoverageGoal): string {
  return sha256Text(JSON.stringify(goal));
}

export function metPath(folder: string, goal: CoverageGoal): string {
  return join(folder, `${goal.name}-met.json`);
}

/** Where it is kept that a build matched the original in everything the goal covers. */
export function comparedPath(folder: string, goal: CoverageGoal): string {
  return join(folder, `${goal.name}-compared.json`);
}

/** The original's methods as the thread that met the goal listed them. */
export function originalMethodsPath(folder: string): string {
  return join(folder, "original-methods.json");
}

function holds(path: string, goal: CoverageGoal): boolean {
  if (!existsSync(path)) return false;
  return readDocument(path, MetSchema).goalSha256 === coverageGoalSha256(goal);
}

/** Whether an earlier thread found the build like the original in every case of the met goal. */
export function wasCompared(folder: string, goal: CoverageGoal): boolean {
  return holds(comparedPath(folder, goal), goal);
}

/**
 * Whether an earlier thread met the goal as it is now. It stays met when the source changes later:
 * the steps it was a condition for change the source.
 */
export function wasMet(folder: string, goal: CoverageGoal): boolean {
  return holds(metPath(folder, goal), goal);
}

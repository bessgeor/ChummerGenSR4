import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";

/** What is counted, each as the part that the cases reach in the original app. */
export const measureNames = [
  "controls",
  "actions",
  "messages",
  "tooltips",
  "methods",
  "properties",
  "characters",
] as const;
export type MeasureName = (typeof measureNames)[number];

const percent = z.number().min(0).max(100);

const pattern = z.string().refine((text) => {
  try {
    return new RegExp(text).source.length > 0;
  } catch {
    return false;
  }
}, "an exception names its items by a regular expression");

/** The items of an exception: a pattern of their names, or the names themselves. */
const items = z.union([pattern, z.array(z.string().min(1)).min(1)]);
type Items = z.infer<typeof items>;

function matcher(named: Items): (name: string) => boolean {
  if (typeof named !== "string") {
    const names = new Set(named);
    return (name) => names.has(name);
  }
  const expression = new RegExp(named);
  return (name) => expression.test(name);
}

/**
 * A goal of the cases, `workflow/goals/<name>.json`: how much of the original app
 * they must reach before a goal that names it in `after` starts.
 */
export const CoverageGoalSchema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string().min(1),
  objective: z.string().min(1),
  /** The built library that holds the character model, whose methods are counted. */
  library: z.string().regex(/^[\w.-]+\.dll$/),
  /** The app that the cases run in while they cover: the original alone, never a build. */
  measuredOn: z.literal("original"),
  /** What makes an item of each measure count, for whoever reads the goal. */
  counts: z.strictObject({
    controls: z.string().min(1),
    actions: z.string().min(1),
    messages: z.string().min(1),
    tooltips: z.string().min(1),
    methods: z.string().min(1),
    properties: z.string().min(1),
    characters: z.string().min(1),
  }),
  /** What the goal that waits for this one does before its first step. */
  handsOver: z.string().min(1),
  /** The percentage of each measure that must be covered. */
  atLeast: z.strictObject({
    controls: percent,
    actions: percent,
    messages: percent,
    tooltips: percent,
    methods: percent,
    properties: percent,
    characters: percent,
  }),
  /** How many targets a thread's discovery takes while the goal is not met. */
  targetsPerThread: z.number().int().min(1).max(10),
  /**
   * What a person agreed to leave out, by the names `coverage.json` lists. Nothing else
   * is left out: what no case can reach yet is counted as missing.
   */
  exceptions: z.array(
    z.strictObject({
      reason: z.string().min(1),
      /** What ends an exception that is only put off; absent for one that stays. */
      until: z.string().min(1).optional(),
      controls: items.optional(),
      actions: items.optional(),
      tooltips: items.optional(),
      methods: items.optional(),
      properties: items.optional(),
    }),
  ),
  /** What the measures cannot see, for whoever reads them. */
  blindSpots: z.array(z.string().min(1)),
});
export type CoverageGoal = z.infer<typeof CoverageGoalSchema>;

/** The measures whose items an exception can name; a message goes with the actions that show it. */
export type ExceptedMeasure = "controls" | "actions" | "tooltips" | "methods" | "properties";

/** The items of one measure that the goal leaves out, by the reason, and whether it left one out. */
export class Exceptions {
  readonly found: ReadonlyMap<string, string[]>;
  private readonly named: readonly {
    readonly reason: string;
    readonly has: (name: string) => boolean;
  }[];

  constructor(goal: Pick<CoverageGoal, "exceptions">, measure: ExceptedMeasure) {
    this.named = goal.exceptions.flatMap((item) => {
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

export function readCoverageGoal(folder: string, name: string): CoverageGoal {
  const path = join(folder, `${name}.json`);
  if (!existsSync(path)) throw new SetupError(`There is no coverage goal '${name}' (${path}).`);
  const goal = readDocument(path, CoverageGoalSchema);
  if (goal.name !== name) throw new SetupError(`${path} is of the goal '${goal.name}'.`);
  return goal;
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

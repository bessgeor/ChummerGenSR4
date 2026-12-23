import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";

/** What is counted, each as the part that a comparison with the original app covers. */
export const measureNames = ["controls", "actions", "messages", "methods", "characters"] as const;
export type MeasureName = (typeof measureNames)[number];

const percent = z.number().min(0).max(100);

const pattern = z.string().refine((text) => {
  try {
    return new RegExp(text).source.length > 0;
  } catch {
    return false;
  }
}, "a set-aside is a regular expression");

/**
 * A goal of the cases, `workflow/goals/<name>.json`: how much of the app they must compare with
 * the original before a goal that names it in `after` takes a step.
 */
export const CoverageGoalSchema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string().min(1),
  objective: z.string().min(1),
  /** The built library that holds the character model, whose methods are counted. */
  library: z.string().regex(/^[\w.-]+\.dll$/),
  /** The percentage of each measure that must be covered. */
  atLeast: z.strictObject({
    controls: percent,
    actions: percent,
    messages: percent,
    methods: percent,
    characters: percent,
  }),
  /** How many targets a thread's discovery takes while the goal is not met. */
  targetsPerThread: z.number().int().min(1).max(10),
  /** Methods that no case can reach, by a pattern of their name; they are listed, not counted. */
  setAside: z.array(z.strictObject({ methods: pattern, reason: z.string().min(1) })),
  /** What the measures cannot see, for whoever reads them. */
  blindSpots: z.array(z.string().min(1)),
});
export type CoverageGoal = z.infer<typeof CoverageGoalSchema>;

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

/**
 * Whether an earlier thread met the goal as it is now. It stays met when the source changes later:
 * the steps it was a condition for change the source.
 */
export function wasMet(folder: string, goal: CoverageGoal): boolean {
  const path = metPath(folder, goal);
  if (!existsSync(path)) return false;
  return readDocument(path, MetSchema).goalSha256 === coverageGoalSha256(goal);
}

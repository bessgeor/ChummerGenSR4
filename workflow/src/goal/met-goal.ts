import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { GoalFileSchema, goalsFolder, readGoalFile, type GoalFile } from "./goal-file.js";

/** That a thread met a goal, as this machine keeps it: `<goal>-met.json`. */
export const MetSchema = z.strictObject({
  goalSha256: z.string(),
  thread: z.string().min(1),
  metUtc: z.string(),
});
export type Met = z.infer<typeof MetSchema>;

/** The same in the repository, where it says that every later change has to keep the goal. */
export const GoalRecordSchema = z.strictObject({
  schemaVersion: z.literal(1),
  goal: z.string().min(1),
  ...MetSchema.shape,
});

/** Where the repository keeps the record of a met goal. */
export function goalRecordPath(name: string): string {
  return `workflow/goals/met/${name}.json`;
}

/** What a met goal was measured by. Its review rules measure nothing, so they may change later. */
export function goalSha256(goal: GoalFile): string {
  const { rules: _, ...measured } = goal;
  return sha256Text(JSON.stringify(measured));
}

/** Where this machine keeps the source goals that were met. */
export function metGoalsFolder(workflowFolder: string): string {
  return join(workflowFolder, "goals");
}

export function metPath(folder: string, goal: Pick<GoalFile, "name">): string {
  return join(folder, `${goal.name}-met.json`);
}

/** What `path` records of the goal as it is now; null when nothing, or when the goal changed since. */
export function heldRecord(path: string, goal: GoalFile): Met | null {
  if (!existsSync(path)) return null;
  const met = readDocument(path, MetSchema);
  return met.goalSha256 === goalSha256(goal) ? met : null;
}

/** Records that a thread met the goal, unless an earlier one is recorded for the same goal. */
export function recordMet(folder: string, goal: GoalFile, thread: string, now: Date): void {
  const path = metPath(folder, goal);
  if (heldRecord(path, goal) !== null) return;
  const met: Met = { goalSha256: goalSha256(goal), thread, metUtc: now.toISOString() };
  writeDocument(path, met);
}

/** That met goals stand in the way of a goal, as this machine keeps it: `<goal>-blocked.json`. */
const BlockedSchema = z.strictObject({
  goalSha256: z.string(),
  by: z.array(z.strictObject({ goal: z.string().min(1), goalSha256: z.string() })).min(1),
  loop: z.string().min(1),
  blockedUtc: z.string(),
});

function blockedPath(folder: string, goal: Pick<GoalFile, "name">): string {
  return join(folder, `${goal.name}-blocked.json`);
}

/** Records that the goal cannot be reached without breaking the met goals `by`. */
export function recordBlocked(
  folder: string,
  goal: GoalFile,
  by: readonly GoalFile[],
  loop: string,
  now: Date,
): void {
  writeDocument(blockedPath(folder, goal), {
    goalSha256: goalSha256(goal),
    by: by.map((met) => ({ goal: met.name, goalSha256: goalSha256(met) })),
    loop,
    blockedUtc: now.toISOString(),
  });
}

/** What is recorded of a conflict of the goal as it is now, or null. */
export function readBlocked(folder: string, goal: GoalFile): z.infer<typeof BlockedSchema> | null {
  const path = blockedPath(folder, goal);
  if (!existsSync(path)) return null;
  const blocked = readDocument(path, BlockedSchema);
  return blocked.goalSha256 === goalSha256(goal) ? blocked : null;
}

/**
 * The met goals that stand in the goal's way. The record holds until a person changes the goal or
 * one of those, takes the guard off one, or deletes the file to have the goal tried again.
 */
export function blockers(
  folder: string,
  goal: GoalFile,
  goals: ReadonlyMap<string, GoalFile>,
  isMet: (goal: GoalFile) => boolean,
): readonly string[] {
  const blocked = readBlocked(folder, goal);
  if (blocked === null) return [];
  const holds = blocked.by.every((item) => {
    const met = goals.get(item.goal);
    return met !== undefined && goalSha256(met) === item.goalSha256 && isMet(met);
  });
  return holds ? blocked.by.map((item) => item.goal) : [];
}

/**
 * Where a goal stands: `proposed` until a person approved its measure, `waiting` while the goal it
 * comes after is not guarded, `blocked` while met goals stand in its way, then `approved`, and
 * `guarded` once it was met.
 */
export type GoalStanding =
  | { readonly state: "proposed" | "approved" | "guarded" }
  | { readonly state: "waiting"; readonly after: string }
  | { readonly state: "blocked"; readonly by: readonly string[] };

/** Every goal of the repository by its name; one that comes after itself is a setup error. */
export function readGoals(repositoryRoot: string): ReadonlyMap<string, GoalFile> {
  const folder = goalsFolder(repositoryRoot);
  if (!existsSync(folder)) return new Map();
  const names = readdirSync(folder)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .sort();
  const goals = new Map(
    names.map((name) => [name, readGoalFile(repositoryRoot, name, GoalFileSchema)] as const),
  );
  for (const goal of goals.values()) {
    const seen = new Set([goal.name]);
    for (let after = goal.after; after !== undefined; after = goals.get(after)!.after) {
      if (!goals.has(after)) throw new SetupError(`The goal ${after} does not exist.`);
      if (seen.has(after)) throw new SetupError(`The goal ${after} waits for itself.`);
      seen.add(after);
    }
  }
  return goals;
}

/** Where every goal stands; `isMet` tells whether a goal was met as it is now, `blockedBy` what blocks it. */
export function goalStandings(
  goals: ReadonlyMap<string, GoalFile>,
  isMet: (goal: GoalFile) => boolean,
  blockedBy: (goal: GoalFile) => readonly string[],
): ReadonlyMap<string, GoalStanding> {
  const standing = (goal: GoalFile): GoalStanding => {
    if (goal.approved === undefined) return { state: "proposed" };
    if (isMet(goal)) return { state: "guarded" };
    const { after } = goal;
    if (after !== undefined && standing(goals.get(after)!).state !== "guarded")
      return { state: "waiting", after };
    const by = blockedBy(goal);
    if (by.length > 0) return { state: "blocked", by };
    return { state: "approved" };
  };
  return new Map([...goals].map(([name, goal]) => [name, standing(goal)]));
}

/** Whether the repository's own record says that the goal, as it is now, was met. */
export function isRecorded(repositoryRoot: string, goal: GoalFile): boolean {
  const path = join(repositoryRoot, goalRecordPath(goal.name));
  if (!existsSync(path)) return false;
  return readDocument(path, GoalRecordSchema).goalSha256 === goalSha256(goal);
}

export function describeStanding(name: string, standing: GoalStanding): string {
  if (standing.state === "waiting") return `Goal ${name}: waiting for ${standing.after}`;
  if (standing.state === "blocked") {
    const by = standing.by.join(", ");
    return `Goal ${name}: blocked by ${by}, which was met; a person has to decide`;
  }
  return `Goal ${name}: ${standing.state}`;
}

/** The goals that work may start on, the one approved first first; pull requests of a day go by number. */
export function readyGoals(
  goals: ReadonlyMap<string, GoalFile>,
  standings: ReadonlyMap<string, GoalStanding>,
): string[] {
  const key = ({ approved, name }: GoalFile) => {
    const number = String(approved?.pullRequest ?? 0).padStart(9, "0");
    return `${approved?.date ?? ""} ${number} ${name}`;
  };
  return [...goals.values()]
    .filter((goal) => standings.get(goal.name)?.state === "approved")
    .sort((left, right) => (key(left) < key(right) ? -1 : 1))
    .map((goal) => goal.name);
}

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { PlannedCase } from "../cases/case-plan.js";
import { coverageFolder } from "../coverage/coverage-goal.js";
import {
  DeclaredWaysSchema,
  keptWaysPath,
  waysPath,
  type DeclaredWays,
} from "../coverage/declared-ways.js";
import { brokenWaysIn } from "../coverage/source-ways.js";
import type { WorkflowPaths } from "../paths.js";
import { readDocument } from "../steps/read-document.js";
import type { GoalFile, SourceGoal } from "./goal-file.js";
import {
  blockers,
  describeStanding,
  goalStandings,
  heldRecord,
  isRecorded,
  metGoalsFolder,
  metPath,
  readBlocked,
  readGoals,
  readyGoals,
  recordBlocked,
  type Met,
} from "./met-goal.js";

type Paths = Pick<WorkflowPaths, "repositoryRoot" | "workflowFolder">;

/** This machine's record that the goal, as it is now, was met; a coverage goal's lies by its runs. */
function metHere({ workflowFolder }: Paths, goal: GoalFile): Met | null {
  const isCoverage = goal.step === "discover";
  const folder = isCoverage ? coverageFolder(workflowFolder) : metGoalsFolder(workflowFolder);
  return heldRecord(metPath(folder, goal), goal);
}

/** What keeps a goal that was met, beside its measure: a coverage goal's ways. */
function waysHere({ workflowFolder }: Paths, goal: GoalFile): DeclaredWays | null {
  const path = keptWaysPath(coverageFolder(workflowFolder), goal);
  if (goal.step !== "discover" || !existsSync(path)) return null;
  return readDocument(path, DeclaredWaysSchema);
}

/** A goal that a thread of this machine met, its record and, for a coverage goal, its ways. */
export type MetGoal = {
  readonly goal: GoalFile;
  readonly met: Met;
  readonly ways: DeclaredWays | null;
};

/** The repository's goals that threads of this machine met. */
export function goalsMetHere(paths: Paths): MetGoal[] {
  return [...readGoals(paths.repositoryRoot).values()].flatMap((goal) => {
    const met = metHere(paths, goal);
    return met === null ? [] : [{ goal, met, ways: waysHere(paths, goal) }];
  });
}

/** How work on a goal came to an end on this machine. */
export type GoalEnd = {
  readonly goal: GoalFile;
  readonly outcome: "met" | "blocked";
  /** The met goals that stand in its way. */
  readonly by: readonly string[];
  readonly endedUtc: string;
};

/** The goals, as they are now, that threads of this machine met or gave up for met ones. */
export function goalsEndedHere(paths: Paths): GoalEnd[] {
  return [...readGoals(paths.repositoryRoot).values()].flatMap((goal): GoalEnd[] => {
    const met = metHere(paths, goal);
    if (met !== null) return [{ goal, outcome: "met", by: [], endedUtc: met.metUtc }];
    const blocked = readBlocked(metGoalsFolder(paths.workflowFolder), goal);
    if (blocked === null) return [];
    const by = blocked.by.map((item) => item.goal);
    return [{ goal, outcome: "blocked", by, endedUtc: blocked.blockedUtc }];
  });
}

/** Whether a thread of this machine met the goal as it is now, or the repository says that one did. */
export function wasGoalMet(paths: Paths, goal: GoalFile): boolean {
  return metHere(paths, goal) !== null || isRecorded(paths.repositoryRoot, goal);
}

/** The met goals of this machine or the repository that are measured on a build. */
export function guardedHere(paths: Paths): SourceGoal[] {
  return [...readGoals(paths.repositoryRoot).values()].filter(
    (goal): goal is SourceGoal => goal.step === "develop" && wasGoalMet(paths, goal),
  );
}

/**
 * The met coverage goals whose ways the source of a step and the thread's cases break, with what.
 * The cases are the thread's, since a step's source may lack those discovered last.
 */
export function brokenWaysHere(
  paths: Paths,
  source: string,
  suite: readonly PlannedCase[],
): { readonly goal: string; readonly text: string }[] {
  return [...readGoals(paths.repositoryRoot).values()].flatMap((goal) => {
    if (goal.step !== "discover" || !wasGoalMet(paths, goal)) return [];
    const committed = join(paths.repositoryRoot, waysPath(goal.name));
    const own = metHere(paths, goal) === null ? null : waysHere(paths, goal);
    const ways = own ?? readDocument(committed, DeclaredWaysSchema);
    const text = brokenWaysIn(source, goal, ways, suite);
    return text === null ? [] : [{ goal: goal.name, text }];
  });
}

function standingsHere(paths: Paths, goals: ReadonlyMap<string, GoalFile>) {
  const isMet = (goal: GoalFile) => wasGoalMet(paths, goal);
  const folder = metGoalsFolder(paths.workflowFolder);
  return goalStandings(goals, isMet, (goal) => blockers(folder, goal, goals, isMet));
}

/** The goals that work may start on, in their order. */
export function goalsReady(paths: Paths): string[] {
  const goals = readGoals(paths.repositoryRoot);
  return readyGoals(goals, standingsHere(paths, goals));
}

/** The goals whose measure a person approved and that are not met yet. */
export function goalsOpen(paths: Paths): ReadonlySet<string> {
  const goals = [...readGoals(paths.repositoryRoot).values()];
  const open = goals.filter((goal) => goal.approved !== undefined && !wasGoalMet(paths, goal));
  return new Set(open.map((goal) => goal.name));
}

/** Where each goal of the repository stands, a line for each. */
export function standingLines(paths: Paths): string[] {
  const standings = standingsHere(paths, readGoals(paths.repositoryRoot));
  return [...standings].map(([name, standing]) => describeStanding(name, standing));
}

/** Keeps that a loop gave up on the goal because of met ones, until a person decided. */
export function blockGoal(
  paths: Paths,
  { goal, by }: { readonly goal: string; readonly by: readonly string[] },
  loop: string,
  now: Date,
): void {
  const goals = readGoals(paths.repositoryRoot);
  const file = goals.get(goal);
  const met = by.flatMap((name) => goals.get(name) ?? []);
  // One that a person removed meanwhile is out of the way.
  if (file === undefined || met.length < by.length) return;
  recordBlocked(metGoalsFolder(paths.workflowFolder), file, met, loop, now);
}

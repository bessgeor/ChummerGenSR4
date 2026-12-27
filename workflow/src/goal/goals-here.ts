import { existsSync } from "node:fs";
import { coverageFolder } from "../coverage/coverage-goal.js";
import {
  DeclaredWaysSchema,
  keptWaysPath,
  type DeclaredWays,
} from "../coverage/declared-ways.js";
import type { WorkflowPaths } from "../paths.js";
import { readDocument } from "../steps/read-document.js";
import type { GoalFile } from "./goal-file.js";
import {
  describeStanding,
  goalStandings,
  heldRecord,
  isRecorded,
  metGoalsFolder,
  metPath,
  readGoals,
  readyGoals,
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

/** Whether a thread of this machine met the goal as it is now, or the repository says that one did. */
export function wasGoalMet(paths: Paths, goal: GoalFile): boolean {
  return metHere(paths, goal) !== null || isRecorded(paths.repositoryRoot, goal);
}

/** The goals that work may start on, in their order. */
export function goalsReady(paths: Paths): string[] {
  const goals = readGoals(paths.repositoryRoot);
  return readyGoals(goals, goalStandings(goals, (goal) => wasGoalMet(paths, goal)));
}

/** The goals whose measure a person approved and that are not met yet. */
export function goalsOpen(paths: Paths): ReadonlySet<string> {
  const goals = [...readGoals(paths.repositoryRoot).values()];
  const open = goals.filter((goal) => goal.approved !== undefined && !wasGoalMet(paths, goal));
  return new Set(open.map((goal) => goal.name));
}

/** Where each goal of the repository stands, a line for each. */
export function standingLines(paths: Paths): string[] {
  const goals = readGoals(paths.repositoryRoot);
  return [...goalStandings(goals, (goal) => wasGoalMet(paths, goal))].map(([name, standing]) => describeStanding(name, standing));
}

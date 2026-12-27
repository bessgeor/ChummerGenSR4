import { coverageFolder } from "../coverage/coverage-goal.js";
import type { WorkflowPaths } from "../paths.js";
import type { GoalFile } from "./goal-file.js";
import {
  describeStanding,
  goalStandings,
  heldRecord,
  isRecorded,
  metGoalsFolder,
  metPath,
  readGoals,
  type Met,
} from "./met-goal.js";

type Paths = Pick<WorkflowPaths, "repositoryRoot" | "workflowFolder">;

/** This machine's record that the goal, as it is now, was met; a coverage goal's lies by its runs. */
function metHere({ workflowFolder }: Paths, goal: GoalFile): Met | null {
  const isCoverage = goal.step === "discover";
  const folder = isCoverage ? coverageFolder(workflowFolder) : metGoalsFolder(workflowFolder);
  return heldRecord(metPath(folder, goal), goal);
}

/** The repository's goals that threads of this machine met, with their records. */
export function goalsMetHere(paths: Paths): { readonly goal: GoalFile; readonly met: Met }[] {
  return [...readGoals(paths.repositoryRoot).values()].flatMap((goal) => {
    const met = metHere(paths, goal);
    return met === null ? [] : [{ goal, met }];
  });
}

/** Where each goal of the repository stands, a line for each. */
export function standingLines(paths: Paths): string[] {
  const isMet = (goal: GoalFile) =>
    metHere(paths, goal) !== null || isRecorded(paths.repositoryRoot, goal);
  const standings = goalStandings(readGoals(paths.repositoryRoot), isMet);
  return [...standings].map(([name, standing]) => describeStanding(name, standing));
}

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readDocument } from "../steps/read-document.js";
import type { CoverageGoal, GoalFile, SourceGoal } from "./goal-file.js";
import { GoalRecordSchema, goalRecordPath, goalSha256, readGoals } from "./met-goal.js";
import { assessReport, remaining, type ClosureReport } from "./model-assessment.js";

/** The goals the repository records as met, and what is wrong with a record. */
export type Guarded = {
  readonly goals: readonly GoalFile[];
  readonly problems: readonly string[];
};

/**
 * Reads the records of met goals. One whose goal is gone or changed since is a problem and not
 * passed over, or an edit of a goal's file would end its guard without anyone seeing it.
 */
export function readGuarded(repositoryRoot: string): Guarded {
  const folder = join(repositoryRoot, "workflow", "goals", "met");
  if (!existsSync(folder)) return { goals: [], problems: [] };
  const files = readGoals(repositoryRoot);
  const goals: GoalFile[] = [];
  const problems: string[] = [];
  for (const file of readdirSync(folder).sort()) {
    const name = file.replace(/\.json$/, "");
    const goal = files.get(name);
    const record = readDocument(join(folder, file), GoalRecordSchema);
    const remove = `To work toward it again, delete ${goalRecordPath(name)}, which ends its guard.`;
    if (goal === undefined || record.goal !== name) {
      problems.push(`${goalRecordPath(name)} records a goal that does not exist.`);
    } else if (record.goalSha256 !== goalSha256(goal)) {
      problems.push(`The goal ${name} changed since it was met. ${remove}`);
    } else {
      goals.push(goal);
    }
  }
  return { goals, problems };
}

const shown = 20;

/** What a build does against the met goal, or null when it keeps it. */
export function brokenGoal(goal: SourceGoal, report: ClosureReport): string | null {
  const assessment = assessReport(goal, "", report, "");
  if (remaining(assessment) === 0) return null;
  const { findings } = report;
  const lines = findings
    .slice(0, shown)
    .map(({ type, member, kind, target }) => `  ${type}.${member}: ${kind} ${target}`);
  return [
    `The goal ${goal.name} was met, and this change breaks it: ${goal.title}.`,
    ...(assessment.onTarget
      ? []
      : [
          `  ${goal.measure.assembly} targets ${report.targetFramework || "nothing"}, ` +
            `not ${goal.measure.targetFramework}`,
        ]),
    ...lines,
    ...(findings.length > shown ? [`  and ${findings.length - shown} more`] : []),
  ].join("\n");
}

/**
 * What the records and a build break. `closure` measures the build for a goal whose steps change
 * the source, and `brokenWays` says what a coverage goal's ways no longer reach.
 */
export function checkGuarded(
  repositoryRoot: string,
  closure: (goal: SourceGoal) => ClosureReport,
  brokenWays: (goal: CoverageGoal) => string | null,
): { readonly kept: readonly string[]; readonly problems: readonly string[] } {
  const { goals, problems } = readGuarded(repositoryRoot);
  const checked = goals.map((goal) => ({
    goal,
    broken: goal.step === "develop" ? brokenGoal(goal, closure(goal)) : brokenWays(goal),
  }));
  return {
    kept: checked.filter(({ broken }) => broken === null).map(({ goal }) => goal.name),
    problems: [...problems, ...checked.flatMap(({ broken }) => (broken === null ? [] : [broken]))],
  };
}

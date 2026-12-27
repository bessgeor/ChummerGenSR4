import { z } from "zod";
import type { SourceGoal } from "./goal-file.js";

/** The report of `Parity.ModelClosure`. */
export const ClosureReportSchema = z.object({
  schemaVersion: z.literal(1),
  root: z.string(),
  targetFramework: z.string(),
  assemblies: z.array(z.string()),
  types: z.array(z.string()),
  findings: z.array(
    z.object({
      type: z.string(),
      member: z.string(),
      kind: z.enum([
        "reference",
        "literal",
        "unresolved",
        "late-bound",
        "untyped",
        "interface",
      ]),
      target: z.string(),
    }),
  ),
  implementers: z.array(
    z.object({
      assembly: z.string(),
      type: z.string(),
      implements: z.string(),
      findings: z.number().int(),
    }),
  ),
});
export type ClosureReport = z.infer<typeof ClosureReportSchema>;

/** The command line of `Parity.ModelClosure` for the goal's measure of a built library. */
export function closureArguments(
  { root, forbiddenNamespaces }: SourceGoal["measure"],
  assembly: string,
  output: string,
): string[] {
  const forbidden = forbiddenNamespaces.flatMap((name) => ["--forbid", name]);
  return ["--assembly", assembly, "--root", root, ...forbidden, "--output", output];
}

/** How far a built source is from the goal, as its compiled code shows. */
export type ModelAssessment = {
  readonly commit: string;
  /** Forbidden uses in the types the root depends on. */
  readonly uses: number;
  readonly types: number;
  readonly targetFramework: string;
  /** Whether the target framework is the goal's. */
  readonly onTarget: boolean;
  /** The types with uses, the most first. */
  readonly byType: readonly { readonly type: string; readonly uses: number }[];
  /**
   * Types outside the model that use a forbidden namespace behind an interface or base type of
   * it.
   */
  readonly implementers: readonly string[];
  /** The whole report. */
  readonly report: string;
};

export function assessReport(
  goal: SourceGoal,
  commit: string,
  report: ClosureReport,
  path: string,
): ModelAssessment {
  const counts = new Map<string, number>();
  for (const { type } of report.findings) counts.set(type, (counts.get(type) ?? 0) + 1);
  return {
    commit,
    uses: report.findings.length,
    types: report.types.length,
    targetFramework: report.targetFramework,
    onTarget: report.targetFramework.startsWith(goal.measure.targetFramework),
    byType: [...counts]
      .map(([type, uses]) => ({ type, uses }))
      .sort((left, right) => right.uses - left.uses || (left.type < right.type ? -1 : 1)),
    implementers: report.implementers.map((item) => `${item.type} (${item.implements})`),
    report: path,
  };
}

/**
 * What is left until the compiled code meets the goal: the uses, and one more for another
 * framework.
 */
export function remaining(assessment: ModelAssessment): number {
  return assessment.uses + (assessment.onTarget ? 0 : 1);
}

export function describeAssessment(assessment: ModelAssessment): string {
  return (
    `${assessment.uses} forbidden uses in ${assessment.byType.length} of ${assessment.types} ` +
    "types, " +
    `${assessment.targetFramework.length === 0 ? "no target framework" : assessment.targetFramework}`
  );
}

/** Why a change does not count as progress, or null when it does. */
export function noProgress(
  before: ModelAssessment,
  after: ModelAssessment,
  preparatory: boolean,
): string | null {
  if (before.onTarget && !after.onTarget) {
    return (
      `the library now targets ${after.targetFramework}, but it had reached the goal's ` +
      "framework"
    );
  }
  if (after.uses > before.uses) {
    return `the model has ${after.uses} forbidden uses, more than the ${before.uses} before`;
  }
  if (preparatory || remaining(before) === 0 || remaining(after) < remaining(before)) return null;
  return (
    `the model still has ${after.uses} forbidden uses, as before, and the task is not ` +
    "preparatory"
  );
}

import { z } from "zod";
import { inAreas, type SourceGoal } from "./goal-file.js";
import { unsafePath } from "../repair/repair-schemas.js";

/** The planner's answer: the next task toward the goal, or why it knows none. */
export const GoalPlanSchema = z.strictObject({
  outcome: z.enum(["task", "stuck"]),
  /** Why this is the next task, or why there is none. */
  reason: z.string(),
  /** The task in a few words; it becomes the commit's subject. Empty when stuck. */
  title: z.string(),
  instructions: z.array(z.string()),
  /** The files and folders the task is about. */
  files: z.array(z.string()),
  /** Whether the task only prepares later ones, so that it need not lower the number of uses. */
  preparatory: z.boolean(),
  /** The cases whose screens show the changed code first. */
  cases: z.array(z.string()),
  /** The tasks expected after this one, as an outlook. */
  roadmap: z.array(z.string()),
});
export type GoalPlan = z.infer<typeof GoalPlanSchema>;

/** The developer's answer after changing the files of its working folder. */
export const GoalChangeSchema = z.strictObject({
  outcome: z.enum(["changed", "stuck"]),
  /** How the change meets the task and each point of the feedback, or why it cannot be made. */
  reason: z.string(),
  /** The whole change in a few sentences; it becomes the commit's text. */
  summary: z.string(),
});
export type GoalChange = z.infer<typeof GoalChangeSchema>;

export const maximumTitleLength = 72;

/** The errors of a plan, given what it was told; empty when it may be used. */
export function validatePlan(
  plan: GoalPlan,
  goal: SourceGoal,
  cases: readonly string[],
  mayPrepare: boolean,
): string[] {
  if (plan.reason.trim().length === 0) return ["reason is empty"];
  if (plan.outcome === "stuck") return [];
  const errors: string[] = [];
  const title = plan.title.trim();
  if (title.length === 0 || /[\r\n]/.test(title)) errors.push("title is not one line");
  if (title.length > maximumTitleLength) {
    errors.push(`title has ${title.length} characters, more than ${maximumTitleLength}`);
  }
  if (plan.instructions.every((item) => item.trim().length === 0))
    errors.push("instructions are empty");
  if (plan.files.length === 0) errors.push("files is empty");
  for (const path of plan.files) {
    const problem = unsafePath(path.replace(/\/$/, ""));
    if (problem !== null) errors.push(`files: '${path}' ${problem}`);
    else if (!inAreas(goal.areas, `${path}/`)) {
      errors.push(`files: '${path}' is outside ${goal.areas.join(", ")}`);
    }
  }
  if (plan.cases.length === 0) errors.push("cases is empty");
  for (const name of plan.cases) {
    if (!cases.includes(name)) errors.push(`cases: there is no case '${name}'`);
  }
  if (plan.preparatory && !mayPrepare) {
    errors.push(
      "the last accepted tasks were preparatory, so this one must lower the number of uses",
    );
  }
  return errors;
}

export function validateChange(change: GoalChange): string[] {
  const errors: string[] = [];
  if (change.reason.trim().length === 0) errors.push("reason is empty");
  if (change.outcome === "changed" && change.summary.trim().length === 0)
    errors.push("summary is empty");
  return errors;
}

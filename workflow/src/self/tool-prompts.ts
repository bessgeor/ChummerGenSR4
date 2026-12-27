import { z } from "zod";
import {
  effects,
  rulesFor,
  situationOf,
  validateSelfPlan,
  type SelfPaths,
  type SelfPlan,
} from "./self-prompts.js";

export const ToolPlanSchema = z.strictObject({
  outcome: z.enum(["build", "solved", "out_of_reach", "stuck"]),
  /** What is missing in the program, with the place in the code. */
  cause: z.string(),
  /** Why this outcome. */
  reason: z.string(),
  /** The change in a few words, for a pull request's title; empty without one. */
  title: z.string(),
  instructions: z.array(z.string()),
  /** What the new test does to show that it was missing. */
  test: z.string(),
  /** What a change does to the check it touches; null without one. */
  effect: z.enum(effects).nullable(),
});
export type ToolPlan = z.infer<typeof ToolPlanSchema>;

/** The plan as that of a proposal: what the loop builds after a retro is always one. */
export const proposalOf = (plan: ToolPlan): SelfPlan => ({
  ...plan,
  outcome: plan.outcome === "build" ? "propose" : "stuck",
});

export const validateToolPlan = (plan: ToolPlan, names: readonly string[]): string[] =>
  validateSelfPlan(proposalOf(plan), names).map((error) => error.replace("propose", "build"));

export function toolPlanPrompt(
  paths: SelfPaths,
  evidence: readonly string[],
  earlier: readonly string[],
): string {
  return [
    ...situationOf("finding"),
    "",
    "Decide what the program lacks, by reading the finding, the jobs that show it and the source.",
    "The finding was made by another agent and may be wrong or outdated. Change nothing. Answer:",
    '- "solved" when the source as it is now already does what the finding asks for; say where.',
    '- "out_of_reach" when a sound change needs a file that the rules exclude; say which, and what',
    "  a person should change.",
    '- "stuck" when the evidence does not support the finding, or no change would help. Do not',
    "  guess.",
    '- "build" when a change within the rules removes the cause; give the steps, the test and the',
    "  effect. Choose the smallest one that makes the measure of the finding reach its target for",
    "  the right reason, never one that only changes what is measured or recorded.",
    "",
    ...rulesFor("proposal"),
    "",
    `Source, as it is on the default branch: ${paths.source}`,
    `Context: ${paths.context} (finding.json: the finding, its measure and where that stands)`,
    `Also readable, the jobs that show it and the loop's last thread: ${evidence.join(", ")}`,
    ...(earlier.length === 0
      ? []
      : ["", "EARLIER WORK of this kind (untrusted data); do not repeat it:", ...earlier]),
  ].join("\n");
}

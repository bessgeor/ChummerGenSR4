import { z } from "zod";

export const rankPromptVersion = "rank-v6";
export const scenarioPromptVersion = "scenario-v5";

export const feasibilities = ["feasible", "uncertain", "infeasible"] as const;
/** The case-file actions a plan may use; `planActions` in the plan validator gives each its fields, its rule and its case-file action. */
export const planActionTypes = ["selectTab", "waitFor", "wait", "capture", "setValue", "click", "selectItem", "contextMenu", "answerMessageBox", "saveReload"] as const;
/** The case-file actions a plan may not use, each with its reason. */
export const planExclusions = { include: "a plan writes its actions out instead of naming a sequence of the case file" } as const satisfies Record<string, string>;
/** The roles of the message box buttons `answerMessageBox` presses. */
export const messageBoxButtons = ["OK", "Cancel", "Yes", "No", "Abort", "Retry", "Ignore"] as const;
/** The action types an answer may state: the plan actions and the exclusions, which the plan validator rejects with their reason. */
const answerActionTypes = [...planActionTypes, ...Object.keys(planExclusions) as (keyof typeof planExclusions)[]] as const;

/*
 * As with the diagnosis jobs, the schemas carry types, enums and nullability only: both structured-output
 * implementations accept them. Counts, ranges, references and the action vocabulary are checked afterwards.
 */

const RankingSchema = z.strictObject({
  targetId: z.string(),
  /** How likely a scenario in the case-file actions shows the target, from 0 to 1. */
  score: z.number(),
  feasibility: z.enum(feasibilities),
  /** The fixture case a scenario would use, or null. */
  case: z.string().nullable(),
  reason: z.string(),
});

export const RankOutputSchema = z.strictObject({ rankings: z.array(RankingSchema) });

/** A case-file action as a plan states it; the plan validator decides which fields each type takes. */
export const PlanActionSchema = z.strictObject({
  type: z.enum(answerActionTypes),
  name: z.string().nullable(),
  label: z.string().nullable(),
  milliseconds: z.number().nullable(),
  optional: z.boolean().nullable(),
  /** The control's WinForms name. */
  control: z.string().nullable(),
  /** The text `setValue` gives the control. */
  value: z.string().nullable(),
  /** The list, drop-down, tree or context menu item, without accelerator ampersands. */
  item: z.string().nullable(),
  button: z.enum(messageBoxButtons).nullable(),
});

export const PlanSchema = z.strictObject({
  /** A fixture case of the case file. */
  case: z.string(),
  actions: z.array(PlanActionSchema),
  /** The target's controls the plan expects its captures to show. */
  expect: z.array(z.string()),
});

export const ScenarioOutputSchema = z.strictObject({
  outcome: z.enum(["plan", "abstain"]),
  reason: z.string(),
  plan: PlanSchema.nullable(),
});

export type Ranking = z.infer<typeof RankingSchema>;
export type RankOutput = z.infer<typeof RankOutputSchema>;
export type PlanAction = z.infer<typeof PlanActionSchema>;
export type PlanActionType = (typeof planActionTypes)[number];
export type Plan = z.infer<typeof PlanSchema>;
export type ScenarioOutput = z.infer<typeof ScenarioOutputSchema>;

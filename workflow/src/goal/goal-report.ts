import { z } from "zod";
import { CoverageOutcomeSchema, describeMeasures } from "../coverage/coverage-report.js";
import { goalStages } from "../evals/eval-record.js";
import type { GoalOutcome } from "../loop/outcome.js";
import { StepModelsSchema } from "./goal-history.js";
import type { GoalFile } from "./goal-file.js";
import type { GoalState } from "./goal-state.js";
import { describeAssessment, type ModelAssessment } from "./model-assessment.js";
import { describeQuickTests } from "./quick-tests.js";
import { describeStyle } from "./style-report.js";

const MeasureSchema = z.strictObject({
  commit: z.string(),
  uses: z.number().int(),
  types: z.number().int(),
  targetFramework: z.string(),
  onTarget: z.boolean(),
});

/** The thread's `goal.json`, also the `goal` of its `outcome.json`. */
export const GoalDocumentSchema = z.strictObject({
  threadId: z.string().min(1),
  goal: z.string().min(1),
  title: z.string().min(1),
  /** The folders a step may change. */
  areas: z.array(z.string()),
  status: z.enum(["met", "unmet"]),
  /** Why the goal is met or why the thread stopped working on it. */
  reason: z.string(),
  /** The compiled model when the thread started and as its last accepted step left it. */
  before: MeasureSchema.nullable(),
  after: MeasureSchema.nullable(),
  /** What quick tests run of the code they keep; absent when they keep none or were not run. */
  quickTests: z
    .strictObject({ methods: z.number().int(), untested: z.array(z.string()) })
    .optional(),
  /** What an audit found although the measure showed nothing. */
  audit: z.array(z.string()).nullable(),
  steps: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string().nullable(),
      preparatory: z.boolean(),
      outcome: z.enum(["promoted", "rejected"]),
      stage: z.enum(goalStages).nullable(),
      reason: z.string().nullable(),
      summary: z.string().nullable(),
      commit: z.string().nullable(),
      before: z.number().int(),
      after: z.number().int().nullable(),
      change: z
        .strictObject({
          files: z.number().int(),
          added: z.number().int(),
          removed: z.number().int(),
        })
        .nullable(),
      style: z
        .strictObject({
          longFiles: z.array(
            z.strictObject({
              path: z.string(),
              lines: z.number().int(),
              before: z.number().int().nullable(),
            }),
          ),
          wideLines: z.array(z.strictObject({ path: z.string(), count: z.number().int() })),
          partialTypes: z.array(z.string()),
        })
        .nullable(),
      rounds: z.number().int(),
      sizeLimit: z.number().int(),
      records: z.array(z.string()),
      models: StepModelsSchema,
      savesCompared: z.boolean(),
      breaks: z.array(z.string()).optional(),
      executionFailure: z.boolean(),
    }),
  ),
  modelMilliseconds: z.number(),
  /** What the goal waited for; null when nothing was due, absent in a document written before. */
  coverage: CoverageOutcomeSchema.nullable().optional(),
});
export type GoalDocument = z.infer<typeof GoalDocumentSchema>;

function measure(assessment: ModelAssessment | null): GoalDocument["before"] {
  if (assessment === null) return null;
  const { commit, uses, types, targetFramework, onTarget } = assessment;
  return { commit, uses, types, targetFramework, onTarget };
}

export function goalDocument(threadId: string, goal: GoalState<GoalFile>): GoalDocument {
  if (goal.status === "working") throw new Error(`The goal ${goal.goal.name} is still worked on.`);
  return GoalDocumentSchema.parse({
    threadId,
    goal: goal.goal.name,
    title: goal.goal.title,
    areas: goal.goal.step === "develop" ? goal.goal.areas : [],
    status: goal.status,
    reason: goal.reason ?? "",
    before: measure(goal.first),
    after: measure(goal.assessment),
    ...(goal.quickTests == null ? {} : { quickTests: goal.quickTests }),
    audit: goal.audit === null ? null : [...goal.audit.findings],
    steps: goal.steps,
    modelMilliseconds: goal.spentMs,
    coverage: goal.coverage ?? null,
  });
}

function describeKept({ goal, quickTests }: GoalState<GoalFile>): string {
  if (goal.step === "discover" || quickTests == null) return "";
  return `${describeQuickTests(goal, quickTests)}; `;
}

/** The goal's lines of the end-of-run report. */
export function describeGoal(goal: GoalState<GoalFile> | null | undefined): string[] {
  if (goal == null || goal.status === "working") return [];
  const { name } = goal.goal;
  const { coverage } = goal;
  return [
    ...(coverage == null
      ? []
      : [
          `Goal ${coverage.goal}: ${coverage.met ? "MET" : "not met yet"}; ` +
            describeMeasures(coverage.measures),
        ]),
    ...goal.steps.map(
      (step) =>
        `Goal ${name} ${step.id}: ` +
        `${step.outcome}${step.stage === null ? "" : ` at ${step.stage}: ${step.reason}`}; ` +
        `${step.before} -> ${step.after ?? "-"} left in ${step.rounds} rounds; ` +
        `${step.title ?? "no plan"}` +
        `${step.style === null || step.outcome === "rejected" ? "" : `; ${describeStyle(step.style).join("; ")}`}`,
    ),
    `Goal ${name}: ${goal.status === "met" ? "MET" : "not met yet"}; ` +
      `${goal.assessment === null ? "not measured" : describeAssessment(goal.assessment)}; ` +
      `${describeKept(goal)}` +
      `${goal.reason ?? ""}`,
  ];
}

/**
 * The goal's part of a run's exit status: 2 when captures of a step failed to run. An unmet goal
 * is no failure.
 */
export function goalStatus(goal: GoalState<GoalFile> | null | undefined): 0 | 2 {
  return goal?.steps.some((step) => step.executionFailure) === true ? 2 : 0;
}

/** Whether each accepted step reached the branch the thread started on, and why not. */
type StepMerges = Readonly<
  Record<string, { readonly merged: boolean; readonly reason: string | null }>
>;

/**
 * The goal's part of the thread's `outcome.json`. An accepted step counts only once it is merged:
 * the next thread starts from the branch.
 */
export function goalOutcome(goal: GoalState<GoalFile> | null, merges: StepMerges): GoalOutcome | null {
  if (goal === null) return null;
  if (goal.status === "working") throw new Error(`The goal ${goal.goal.name} is still worked on.`);
  const accepted = goal.steps.filter((step) => step.outcome === "promoted");
  const merged = accepted.filter((step) => merges[step.id]?.merged === true);
  const unmerged = accepted
    .filter((step) => !merged.includes(step))
    .map((step) => [step.id, merges[step.id]?.reason ?? "it was not merged"] as const);
  const leftBefore = goal.first?.uses ?? null;
  const breaks = [...new Set(goal.steps.flatMap((step) => step.breaks ?? []))];
  const outcome = {
    name: goal.goal.name,
    ...(goal.coverage == null ? {} : { coverage: goal.coverage }),
    leftBefore,
    promoted: merged.map((step) => step.id),
    unmerged: Object.fromEntries(unmerged),
    rejected: goal.steps.filter((step) => step.outcome === "rejected").map((step) => step.id),
    ...(breaks.length === 0 ? {} : { breaks }),
  };
  if (unmerged.length === 0)
    return {
      ...outcome,
      status: goal.status,
      reason: goal.reason,
      leftAfter: goal.assessment?.uses ?? null,
    };
  const [id, reason] = unmerged[0]!;
  return {
    ...outcome,
    status: "unmet",
    reason: `the accepted step ${id} was not merged: ${reason}`,
    leftAfter: merged.at(-1)?.after ?? leftBefore,
  };
}

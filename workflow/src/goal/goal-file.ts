import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CoverageMeasureSchema } from "../coverage/coverage-measure.js";
import { SetupError } from "../host/setup-error.js";
import { ReviewRuleSchema } from "../repair/review-rules.js";
import { readDocument } from "../steps/read-document.js";

const folder = z
  .string()
  .regex(/^(?!.*(?:^|\/)\.\.?\/)[^/\\:][^\\:]*\/$/, "an area is a folder with / at its end");

/** The measure `model-closure`: what a type of the built library reaches. */
const ModelMeasureSchema = z.strictObject({
  tool: z.literal("model-closure"),
  /** The built library that holds the model, beside the app's executable. */
  assembly: z.string().regex(/^[\w.-]+\.dll$/),
  /** The type whose dependencies are checked. */
  root: z.string().min(1),
  /** No type the root depends on may use these namespaces. */
  forbiddenNamespaces: z.array(z.string().min(1)).min(1),
  /** What the library's target framework must start with. */
  targetFramework: z.string().min(1),
});

/** What every goal has; `kept` is what can keep a sentence of its kind once the goal is met. */
function shared<Kept extends z.ZodType>(kept: Kept) {
  return {
    schemaVersion: z.literal(2),
    name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    title: z.string().min(1),
    /** The goal in sentences: each must hold, and `proof` shows that it does. */
    statements: z
      .array(
        z.strictObject({ says: z.string().min(1), proof: z.enum(["measure", "comparison"]), kept }),
      )
      .min(1),
    /** The goal, another file of the folder, that must be met before this one starts. */
    after: z.string().min(1).optional(),
    notes: z.array(z.string().min(1)),
    /** What no program can check and a reviewer of a change has to. */
    rules: z.array(ReviewRuleSchema).optional(),
    /** When a person approved the measure, and the pull request that shows it; absent until then. */
    approved: z
      .strictObject({
        date: z.iso.date(),
        pullRequest: z.number().int().positive(),
        /** Of the goal, its intent and its decisions; the engine needs it (`goal-approval.ts`). */
        fingerprint: z.string().regex(/^[0-9a-f]{64}$/).optional(),
      })
      .optional(),
  };
}

/** A goal whose steps are cases that a thread discovers in the original app. */
export const CoverageGoalSchema = z.strictObject({
  /** Kept by its `ways`: each item has a declared case that reaches it (`declared-ways.ts`). */
  ...shared(z.literal("ways")),
  step: z.literal("discover"),
  /** How many targets a thread's discovery takes while the goal is not met. */
  targetsPerThread: z.number().int().min(1).max(10),
  measure: CoverageMeasureSchema,
});
export type CoverageGoal = z.infer<typeof CoverageGoalSchema>;

/** A goal whose steps are changes of the source that agents plan, write and review. */
export const SourceGoalSchema = z
  .strictObject({
    /**
     * Kept by its `measure`, which CI takes of every later build, or by the `earlier-goal` that
     * this one comes after, when that goal keeps what the sentence is about.
     */
    ...shared(z.enum(["measure", "earlier-goal"])),
    step: z.literal("develop"),
    measure: ModelMeasureSchema,
    /** What must pass besides the measure. */
    acceptance: z.strictObject({
      /**
       * What a build does before the first step, in the cases of the goal this one comes after;
       * each step is then compared, too.
       */
      comparison: z.string().min(1),
      /** The app's test projects; one that drives real windows needs the desktop. */
      tests: z.array(z.strictObject({ project: z.string().min(1), desktop: z.boolean() })),
    }),
    /** What new and moved code should look like. A step is judged by it, not refused for it. */
    preferences: z.strictObject({
      maximumFileLines: z.number().int().positive(),
      maximumLineWidth: z.number().int().positive(),
      /** Each type in one file of its own: no partial types. */
      wholeTypes: z.boolean(),
    }),
    /** The folders a step may change. */
    areas: z.array(folder).min(1),
  })
  .refine(
    ({ after, statements }) =>
      after !== undefined || statements.every(({ kept }) => kept !== "earlier-goal"),
    "a sentence is kept by an earlier goal, and `after` names none",
  );
export type SourceGoal = z.infer<typeof SourceGoalSchema>;

/**
 * A goal, `workflow/goals/<name>.json`: what a person wants, the tool that measures how far it is
 * reached, and how a step toward it is taken. It lies outside every area, so no agent can change
 * what it is measured by.
 */
export const GoalFileSchema = z.discriminatedUnion("step", [CoverageGoalSchema, SourceGoalSchema]);
export type GoalFile = z.infer<typeof GoalFileSchema>;

export function goalsFolder(repositoryRoot: string): string {
  return join(repositoryRoot, "workflow", "goals");
}

/**
 * Reads the goal `name` as `schema` has it; one that does not exist, names itself otherwise or is
 * of another kind is a setup error.
 */
export function readGoalFile<Goal extends GoalFile>(
  repositoryRoot: string,
  name: string,
  schema: z.ZodType<Goal>,
): Goal {
  const path = join(goalsFolder(repositoryRoot), `${name}.json`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name) || !existsSync(path)) {
    throw new SetupError(`There is no goal '${name}' (${path}).`);
  }
  const goal = readDocument(path, schema);
  if (goal.name !== name) throw new SetupError(`${path} is of the goal '${goal.name}'.`);
  return goal;
}

/** A thread keeps its goal; one that an earlier program wrote is taken as the file has it now. */
export function currentGoal<Goal extends GoalFile>(
  repositoryRoot: string,
  kept: Goal,
  schema: z.ZodType<Goal>,
): Goal {
  if (schema.safeParse(kept).success) return kept;
  return readGoalFile(repositoryRoot, kept.name, schema);
}

/** Reads a goal that agents change the source for. */
export function readGoal(repositoryRoot: string, name: string): SourceGoal {
  return readGoalFile(repositoryRoot, name, SourceGoalSchema);
}

/** Whether a goal's step may change `path`. */
export function inAreas(areas: readonly string[], path: string): boolean {
  return areas.some((area) => path.startsWith(area));
}

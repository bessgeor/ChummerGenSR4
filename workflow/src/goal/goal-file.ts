import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CoverageMeasureSchema } from "../coverage/coverage-measure.js";
import { SetupError } from "../host/setup-error.js";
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
  /**
   * The model's interfaces and base types that the app may stand behind with forbidden work, each
   * with why; a person approves every one. Naming another one that has such work behind it counts
   * as a use.
   */
  allowed: z
    .array(z.strictObject({ type: z.string().min(1), reason: z.string().min(1) }))
    .optional(),
  /** What the library's target framework must start with. */
  targetFramework: z.string().min(1),
});

/** What every goal has. */
const shared = {
  schemaVersion: z.literal(2),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string().min(1),
  /** The goal in sentences, each of which must hold, and what proves it. */
  statements: z
    .array(z.strictObject({ says: z.string().min(1), proof: z.enum(["measure", "comparison"]) }))
    .min(1),
  /** The goal, another file of the folder, that must be met before this one starts. */
  after: z.string().min(1).optional(),
  notes: z.array(z.string().min(1)),
  /** When a person approved the measure, and the pull request that shows it. */
  approved: z.strictObject({ date: z.iso.date(), pullRequest: z.number().int().positive() }),
};

/** A goal whose steps are cases that a thread discovers in the original app. */
export const CoverageGoalSchema = z.strictObject({
  ...shared,
  step: z.literal("discover"),
  /** How many targets a thread's discovery takes while the goal is not met. */
  targetsPerThread: z.number().int().min(1).max(10),
  measure: CoverageMeasureSchema,
});
export type CoverageGoal = z.infer<typeof CoverageGoalSchema>;

/** A goal whose steps are changes of the source that agents plan, write and review. */
export const SourceGoalSchema = z.strictObject({
  ...shared,
  step: z.literal("develop"),
  measure: ModelMeasureSchema,
  /** What must pass besides the measure. */
  acceptance: z.strictObject({
    /**
     * What a build does before the first step, in the cases of the goal this one comes after; each
     * step is then compared, too.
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
});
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

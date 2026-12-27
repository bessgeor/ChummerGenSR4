import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { readDocument } from "../steps/read-document.js";

const folder = z
  .string()
  .regex(/^(?!.*(?:^|\/)\.\.?\/)[^/\\:][^\\:]*\/$/, "an area is a folder with / at its end");

/**
 * A goal of the source code, `workflow/goals/<name>.json`: what a person wants, how the compiled
 * code shows how far it is reached, and where the agents may work on it. It lies outside every
 * area, so no agent can change what it is measured by.
 */
export const GoalFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string().min(1),
  /** The coverage goal, another file of the folder, that must be met before a step starts. */
  after: z.string().min(1).optional(),
  /** The goal in sentences, each of which must hold. */
  objective: z.array(z.string().min(1)).min(1),
  model: z.strictObject({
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
  }),
  /** What new and moved code should look like. A step is judged by it, not refused for it. */
  preferences: z.strictObject({
    maximumFileLines: z.number().int().positive(),
    maximumLineWidth: z.number().int().positive(),
    /** Each type in one file of its own: no partial types. */
    wholeTypes: z.boolean(),
  }),
  areas: z.array(folder).min(1),
  /** The app's test projects; one that drives real windows needs the desktop. */
  tests: z.array(z.strictObject({ project: z.string().min(1), desktop: z.boolean() })),
  notes: z.array(z.string().min(1)),
});
export type GoalFile = z.infer<typeof GoalFileSchema>;

export function goalsFolder(repositoryRoot: string): string {
  return join(repositoryRoot, "workflow", "goals");
}

/** Reads the goal `name`; one that does not exist or names itself otherwise is a setup error. */
export function readGoal(repositoryRoot: string, name: string): GoalFile {
  const path = join(goalsFolder(repositoryRoot), `${name}.json`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name) || !existsSync(path)) {
    throw new SetupError(`There is no goal '${name}' (${path}).`);
  }
  const goal = readDocument(path, GoalFileSchema);
  if (goal.name !== name) throw new SetupError(`${path} is of the goal '${goal.name}'.`);
  return goal;
}

/** Whether a goal's step may change `path`. */
export function inAreas(areas: readonly string[], path: string): boolean {
  return areas.some((area) => path.startsWith(area));
}

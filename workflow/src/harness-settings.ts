import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { jobKinds } from "./agents/agent-job.js";
import { SetupError } from "./host/setup-error.js";
import { isTaskKind, taskKinds, type RetroTopic } from "./retro/task-kinds.js";

const after = z
  .array(z.number().int().positive())
  .min(1)
  .refine(
    (counts) => counts.every((count, index) => index === 0 || count > counts[index - 1]!),
    "each count is larger than the one before",
  );
const thenEvery = z.number().int().positive();

/** When a kind of job or task looks back: after each of these counts of runs, then after every `thenEvery` more. */
const RetroNumbersSchema = z.strictObject({ after, thenEvery });
export type RetroNumbers = z.infer<typeof RetroNumbersSchema>;

/**
 * The settings of the harness that hold on every machine, `workflow/harness.yaml`. A person
 * writes them. Like the adapter, they lie outside everything the loop may change.
 */
export const HarnessSettingsSchema = z.strictObject({
  retro: z.strictObject({
    default: RetroNumbersSchema,
    /** The job kinds with numbers of their own; one they leave out is the default's. */
    jobs: z.partialRecord(z.enum(jobKinds), RetroNumbersSchema.partial()).default({}),
    /** The same for the kinds of task, counted in tasks. */
    tasks: z.partialRecord(z.enum(taskKinds), RetroNumbersSchema.partial()).default({}),
  }),
});
export type HarnessSettings = z.infer<typeof HarnessSettingsSchema>;

export const harnessSettingsPath = fileURLToPath(new URL("../harness.yaml", import.meta.url));

/** Reads the settings; a file that cannot be read or does not match its schema is a setup error. */
export function readHarnessSettings(path = harnessSettingsPath): HarnessSettings {
  let document: unknown;
  try {
    document = parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new SetupError(`${path} cannot be read: ${(error as Error).message}`);
  }
  const parsed = HarnessSettingsSchema.safeParse(document);
  if (!parsed.success)
    throw new SetupError(`${path} does not match its schema: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** The retro numbers of a kind of job or task: its own, and the default's for those it leaves out. */
export function retroNumbers(settings: HarnessSettings, topic: RetroTopic): RetroNumbers {
  const { jobs, tasks } = settings.retro;
  const own = isTaskKind(topic) ? tasks[topic] : jobs[topic];
  return {
    after: own?.after ?? settings.retro.default.after,
    thenEvery: own?.thenEvery ?? settings.retro.default.thenEvery,
  };
}

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { AgentsProfileSchema } from "../agents/agent-settings.js";
import { datasetNamePattern } from "../evals/dataset.js";
import { SetupError } from "../host/setup-error.js";
import { LanesSchema } from "../lanes/lane-settings.js";
import { adapter } from "../adapter.js";

/** When `tune auto` tunes a job kind's prompt, and the dataset and cycle options it uses. */
const autoTuningFields = {
  /** How many new workflow records make a tuning due. */
  every: z.number().int().positive().optional(),
  /** The dataset whose next version a tuning freezes. */
  dataset: z.string().regex(datasetNamePattern, "a dataset name is lower-case letters, digits and dashes").optional(),
  minPass: z.number().min(0).max(1).optional(),
  candidates: z.number().int().min(1).max(3).optional(),
};
const OtherAutoTuningSchema = z.union([z.literal(false), z.strictObject(autoTuningFields)]).optional();

/** The optional local workflow profile: machine-specific defaults, never committed. */
export const ProfileSchema = z.strictObject({
  canonicalCache: z.string().min(1).optional(),
  settingsOverlay: z.string().min(1).optional(),
  cpuPool: z.number().int().min(1).optional(),
  /**
   * New model jobs, builds and captures wait while the machine has less than `minFreeMegabytes` of free memory (default
   * 4096, 0 turns the wait off), checked every `pollSeconds` (default 15); running work goes on.
   */
  memory: z.strictObject({ minFreeMegabytes: z.number().int().min(0).optional(), pollSeconds: z.number().positive().max(3600).optional() }).optional(),
  /** The desktop lanes captures run on; one lane on this machine's desktop when absent. */
  lanes: LanesSchema.optional(),
  agents: AgentsProfileSchema.optional(),
  /** The folder of the certificates that unattended runs need. */
  certificates: z.string().min(1).optional(),
  /** The folder of the active tuning configurations and the holdout ledger. */
  tuning: z.string().min(1).optional(),
  /** The hypothesis prompt's automatic tuning, and the other job kinds'; `false` turns one of those off. */
  autoTuning: z.strictObject({ ...autoTuningFields, challenge: OtherAutoTuningSchema, rank: OtherAutoTuningSchema, scenario: OtherAutoTuningSchema }).optional(),
  diagnosis: z.strictObject({
    /** How many independent hypotheses each cluster gets. */
    hypotheses: z.number().int().min(1).max(3).optional(),
  }).optional(),
  repair: z.strictObject({
    /** How long a repair attempt's model job and build may take together, in minutes; capped like a job's time limit. */
    deadlineMinutes: z.number().positive().max(35_000).optional(),
    /** How many attempts a cluster may get in a thread, the first included. */
    maxAttempts: z.number().int().min(1).max(10).optional(),
    /** How many tries an attempt makes per confirmed hypothesis of its cluster, side by side. */
    tries: z.number().int().min(1).max(3).optional(),
    /** How many rounds of review each try's change gets before its build, 0 for none. */
    reviewRounds: z.number().int().min(0).max(3).optional(),
  }).optional(),
  discovery: z.strictObject({
    /** How many targets get a scenario job when a thread whose scope shows no difference discovers. */
    targets: z.number().int().min(1).max(10).optional(),
  }).optional(),
  /** What a thread started with --goal may spend on it. */
  goal: z.strictObject({
    /** How many steps toward the goal a thread takes. */
    steps: z.number().int().min(1).max(20).optional(),
    /** How many rounds a step's developer gets, and how many reviews may ask for changes. */
    rounds: z.number().int().min(1).max(20).optional(),
    reviewRounds: z.number().int().min(1).max(3).optional(),
    /** Model minutes of a thread's work on the goal after which no step starts, and of one step after which it is given up. */
    budgetMinutes: z.number().positive().max(35_000).optional(),
    stepMinutes: z.number().positive().max(35_000).optional(),
  }).optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export type Environment = Readonly<Record<string, string | undefined>>;

/** The machine-wide folder for the workflow's shared state, in the user's local application data. */
export function localDataFolder(env: Environment): string {
  const localAppData = env["LOCALAPPDATA"];
  if (localAppData === undefined || localAppData.length === 0) {
    throw new SetupError("LOCALAPPDATA is not set, so the machine-wide workflow folder cannot be found.");
  }
  return join(localAppData, adapter.localDataFolder);
}

export function profilePath(env: Environment): string {
  return env["PARITY_WORKFLOW_PROFILE"] ?? join(localDataFolder(env), "workflow-profile.json");
}

/** Reads the profile; a missing file is an empty profile, an unreadable or invalid one a setup error. */
export function loadProfile(env: Environment): Profile {
  const path = profilePath(env);
  if (!existsSync(path)) {
    return {};
  }
  let document: unknown;
  try {
    document = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new SetupError(`The workflow profile ${path} cannot be read: ${(error as Error).message}`);
  }
  const parsed = ProfileSchema.safeParse(document);
  if (!parsed.success) {
    throw new SetupError(`The workflow profile ${path} is invalid: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import { efforts, providers, type AgentRunner } from "../agents/agent-job.js";
import type { AgentSettings } from "../agents/agent-settings.js";
import type { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { TuningSchema } from "../tuning/tuning.js";
import { evaluatedJobKinds } from "./evaluated-job-kinds.js";
import type { ScratchFolder } from "../host/scratch-folder.js";
import type { CaptureInputs } from "./capture-conditions.js";
import { recordNamespace } from "./eval-record.js";

export const runPartitions = ["test", "development", "all"] as const;
export type RunPartition = (typeof runPartitions)[number];

export { evaluatedJobKinds, promptVersions, type EvaluatedJobKind } from "./evaluated-job-kinds.js";

/** How an eval run captures a scenario sample's plan; the timings and the threshold are the item's. */
export const CaptureSettingsSchema = z.strictObject({
  settingsOverlay: z.string().nullable(), canonicalCache: z.string().nullable(),
  canonicalCacheSource: z.enum(["option", "environment", "profile", "default", "off"]),
});
export type CaptureSettings = z.infer<typeof CaptureSettingsSchema>;

const ChoiceSchema = z.strictObject({ provider: z.enum(providers), model: z.string().nullable(), effort: z.enum(efforts), timeoutMinutes: z.number().positive() });

/** What an eval run was started with; a resumed run keeps it. */
export const RunSettingsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  runId: z.string().min(1),
  name: z.string().nullable(),
  dataset: z.strictObject({ folder: z.string(), name: z.string(), version: z.number().int(), hash: z.string() }),
  jobKind: z.enum(evaluatedJobKinds),
  partition: z.enum(runPartitions),
  repeat: z.number().int().positive(),
  choice: ChoiceSchema,
  promptVersion: z.string(),
  /** The tuning configuration the run measures; none for the code's prompt, and none in a run stored before tuning existed. */
  tuning: TuningSchema.nullable().default(null),
  modelPool: z.number().int().positive(),
  executables: z.strictObject({ claude: z.string(), codex: z.string().nullable() }),
  /** Every sample the run has to finish: `<item>-<repetition>`. */
  samples: z.array(z.string()).min(1),
  startedUtc: z.string(),
  /**
   * With `--capture`, how a scenario sample's changed plan is captured on the desktop lane: the settings overlay and the canonical
   * cache; null without it, and in a run stored before captures existed.
   */
  capture: CaptureSettingsSchema.nullable().default(null),
});
export type RunSettings = z.infer<typeof RunSettingsSchema>;

/** The capture of a sample's plan: its run, its execution outcome and, when it did not execute, each side's failures. */
const SampleCaptureSchema = z.strictObject({
  runFolder: z.string().min(1), execution: z.enum(["executed", "failed-plan", "execution-failed"]), failures: z.array(z.string()),
});

/**
 * One finished sample. A diagnosis sample has `prediction` and `rootCause`, a discovery sample `valid` and `reached`, a scenario sample also `yield`;
 * the metrics a job kind does not score are null, and a sample stored before discovery existed reads them as null.
 */
export const SampleSchema = z.strictObject({
  /** `clusterId`: the item's cluster, or for a discovery item its partition key. */
  key: z.string(), itemId: z.string(), clusterId: z.string(), repetition: z.number().int().positive(), recordId: z.string(),
  status: z.enum(["succeeded", "invalid_output", "refused"]), message: z.string().nullable(), output: z.unknown().nullable(),
  prediction: z.boolean().nullable(), rootCause: z.boolean().nullable(),
  valid: z.boolean().nullable().default(null), reached: z.boolean().nullable().default(null),
  /**
   * A scenario sample's yield: the controls and bindings its plan proved; null for the other job kinds and for a scenario sample
   * without one (a changed plan not captured, or one whose capture is `execution-failed`).
   */
  yield: z.number().int().nonnegative().nullable().default(null),
  /**
   * Where the yield came from: `record` (the plan equals a recorded one), `capture` (the run captured the plan), `answer` (an
   * abstention, an invalid plan or a failed job, which yield 0); null without a yield.
   */
  yieldFrom: z.enum(["record", "capture", "answer"]).nullable().default(null),
  /** The capture of the sample's plan when the run captured it, also one that did not execute; null otherwise. */
  capture: SampleCaptureSchema.nullable().default(null),
  durationMs: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative().nullable(),
});
export type Sample = z.infer<typeof SampleSchema>;

/**
 * The keys of the samples whose capture is `execution-failed`: execution failures, apart from anything the samples' answers score.
 * Their samples have no yield, so their items would drop out of a comparison of yields.
 */
export function failedCaptures(samples: readonly Sample[]): string[] {
  return samples.filter((sample) => sample.capture?.execution === "execution-failed").map((sample) => sample.key).sort();
}

/** One capture of an eval run: the named cases of a generated case file, captured with the run's settings. */
export type ScenarioCaptureRequest = {
  readonly settings: CaptureSettings;
  readonly caseFile: string;
  readonly cases: readonly string[];
  readonly threshold: number | null;
  /** Called with the capture inputs as they are right before the capture; it throws when the capture must not run. */
  readonly check: (inputs: CaptureInputs) => void;
  readonly signal?: AbortSignal;
};

/** The desktop work of an eval run with `--capture`: the built candidate, the capture inputs and a capture run with UI trees. */
export type ScenarioCaptureHost = {
  /** The SHA-256 the candidate's build recorded, or undefined without one. */
  readonly candidateSha256: () => string | undefined;
  /** The capture inputs as they are now; the capture tools are built first. */
  readonly inputs: (settings: CaptureSettings, signal?: AbortSignal) => Promise<CaptureInputs>;
  /** Runs the capture runner on the desktop lane, with UI trees, after the request's check of the inputs. */
  readonly capture: (request: ScenarioCaptureRequest) => Promise<{ readonly status: 0 | 1 | 2; readonly runFolder: string }>;
};

export type EvalRunDependencies = {
  readonly store: BaseStore;
  readonly agents: (settings: AgentSettings) => AgentRunner;
  readonly quota: QuotaWaiter;
  readonly runsFolder: string;
  readonly createScratchFolder: (prefix: string) => ScratchFolder;
  readonly now: () => Date;
  readonly log: (line: string) => void;
  readonly newRunId: () => string;
  /** The desktop capture of scenario plans; only a run with `--capture` uses it. */
  readonly scenarioCapture?: ScenarioCaptureHost;
  readonly signal?: AbortSignal;
};

/** What a sample runner gets: the run's dependencies and settings, its agent runner and the signal that stops it. */
export type SampleContext = {
  readonly dependencies: EvalRunDependencies;
  readonly runner: AgentRunner;
  readonly settings: RunSettings;
  readonly signal: AbortSignal;
};

/** The first attempt of a sample without a stored record: attempts stored by an earlier invocation of the run are never replaced. */
export async function nextAttempt(store: BaseStore, settings: RunSettings, itemId: string, repetition: number): Promise<{ recordId: string; attempt: number }> {
  for (let attempt = 1; ; attempt++) {
    const recordId = `${settings.runId}/${itemId}/${repetition}/${attempt}`;
    if ((await store.get(recordNamespace(settings.jobKind), recordId)) === null) return { recordId, attempt };
  }
}

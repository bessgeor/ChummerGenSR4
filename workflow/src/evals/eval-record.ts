import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import { efforts, failureKinds, jobKinds, providers } from "../agents/agent-job.js";
import { SetupError } from "../host/setup-error.js";
import { MeasuredUnderSchema } from "./capture-conditions.js";
import { readsOldWords } from "../goal/goal-left.js";

export const checkLabels = ["confirmed", "refuted", "undecided"] as const;
export type CheckLabel = (typeof checkLabels)[number];

/** How an explanation compares with a known root cause; `symbol` and `file` count as right. */
export const grades = ["symbol", "file", "mechanism", "wrong", "abstained"] as const;
export type Grade = (typeof grades)[number];

export const verdicts = ["correct", "wrong", "unclear"] as const;
export type Verdict = (typeof verdicts)[number];

/** `workflow`: a job of the graph; `eval-run` and `grader`: jobs of the evaluation commands. */
export const origins = ["workflow", "eval-run", "grader"] as const;
export type Origin = (typeof origins)[number];

const HindsightLabelSchema = z.strictObject({ grade: z.enum(grades), item: z.string().min(1), labelledUtc: z.string() });
const ReviewLabelSchema = z.strictObject({ verdict: z.enum(verdicts), note: z.string().nullable(), reviewer: z.string().min(1), reviewedUtc: z.string() });
const GraderLabelSchema = z.strictObject({ score: z.number().min(0).max(1), rationale: z.string().min(1), record: z.string().min(1), gradedUtc: z.string() });

/** Where a rejected repair attempt stopped. */
export const repairStages = ["model", "deadline", "patch", "build", "check"] as const;
export type RepairStage = (typeof repairStages)[number];

/** The outcome of a repair job's attempt: automatic, never gold. */
const RepairLabelSchema = z.strictObject({
  outcome: z.enum(["passed", "rejected"]), stage: z.enum(repairStages).nullable(), reason: z.string().nullable(), labelledUtc: z.string(),
});

/** Where a rejected widening stopped: the patch did not apply, the widened source did not build, a level failed, or the verified source changed nothing to promote. */
export const wideningStages = ["apply", "build", "narrow", "character", "mode", "suite", "promote"] as const;
export type WideningLabelStage = (typeof wideningStages)[number];

/** The outcome of a passed repair attempt's widening: automatic, never gold. */
const WideningLabelSchema = z.strictObject({
  outcome: z.enum(["promoted", "rejected"]), stage: z.enum(wideningStages).nullable(), reason: z.string().nullable(), commit: z.string().nullable(), labelledUtc: z.string(),
});

/** What became of a discovery job's answer once its run decided: automatic, never gold. */
export const discoveryOutcomes = ["proven", "not-proven", "untested", "invalid-plan", "failed-plan", "execution-failed", "abstained"] as const;
export type DiscoveryOutcome = (typeof discoveryOutcomes)[number];

const DiscoveryLabelSchema = z.strictObject({
  outcome: z.enum(discoveryOutcomes),
  /** The scenario's captures that differed beyond the threshold, when it executed; null otherwise and for a rank job. */
  differing: z.number().int().nonnegative().nullable(),
  /**
   * A scenario's yield: the controls and bindings its captures proved that no registry entry for the source proved before; 0 when
   * nothing of it was captured, when both sides failed its plan alike or when it proved nothing. Null for a capture that failed in any
   * other way (`execution-failed`), for a rank job and in a record labelled before yields were recorded.
   */
  yield: z.number().int().nonnegative().nullable().default(null),
  /**
   * The controls and bindings the registry had proved for the source before the scenario's thread, which its yield does not count;
   * null for a rank job, and in a record labelled before yields were recorded.
   */
  provedBefore: z.strictObject({ controls: z.array(z.string()), interactions: z.array(z.string()), tooltips: z.array(z.string()).optional() }).nullable().default(null),
  /** What the scenario's yield was measured under; null for a rank job, and in a record labelled before yields were recorded. */
  measuredUnder: MeasuredUnderSchema.nullable().default(null),
  labelledUtc: z.string(),
});

/** Where a rejected step toward a goal stopped. `job`: a model job failed twice; `budget`: the step's model time ran out. */
export const goalStages = ["plan", "job", "budget", "patch", "build", "progress", "guard", "tests", "review", "saves", "screens", "promote"] as const;
export type GoalStage = (typeof goalStages)[number];

/** What became of the step toward a goal a job worked on: automatic, never gold. */
const GoalLabelSchema = readsOldWords(z.strictObject({
  goal: z.string().min(1),
  outcome: z.enum(["promoted", "rejected"]), stage: z.enum(goalStages).nullable(), reason: z.string().nullable(),
  /** What the goal's measure still found before the step and after it; null when it was never built. */
  leftBefore: z.number().int().nonnegative(), leftAfter: z.number().int().nonnegative().nullable(),
  rounds: z.number().int().nonnegative(),
  /** The step ended because its captures failed to run: nothing is known about its change. False in a label stored before it was kept. */
  executionFailure: z.boolean().default(false),
  labelledUtc: z.string(),
}));

/** The labels of a record, each from its own source; only hindsight and review verdicts are gold. */
const LabelsSchema = z.strictObject({
  check: z.enum(checkLabels).nullable(),
  hindsight: HindsightLabelSchema.nullable(),
  review: ReviewLabelSchema.nullable(),
  grader: GraderLabelSchema.nullable(),
  /** Set once a repair attempt is archived; empty for every other record, and a stored record without the key reads as empty. */
  repair: RepairLabelSchema.nullable().default(null),
  /** Set once a passed repair attempt's widening ends; empty for every other record, and a stored record without the key reads as empty. */
  widening: WideningLabelSchema.nullable().default(null),
  /** Set once a discovery run decides a rank or scenario job's outcome; empty for every other record, and a stored record without the key reads as empty. */
  discovery: DiscoveryLabelSchema.nullable().default(null),
  /** Set once a step toward a goal ends; empty for every other record, and a stored record without the key reads as empty. */
  goal: GoalLabelSchema.nullable().default(null),
});
export type Labels = z.infer<typeof LabelsSchema>;
export type DiscoveryLabel = z.infer<typeof DiscoveryLabelSchema>;
export type HindsightLabel = z.infer<typeof HindsightLabelSchema>;
export type ReviewLabel = z.infer<typeof ReviewLabelSchema>;
export type GraderLabel = z.infer<typeof GraderLabelSchema>;
export type RepairLabel = z.infer<typeof RepairLabelSchema>;
export type GoalLabel = z.infer<typeof GoalLabelSchema>;
export type WideningLabel = z.infer<typeof WideningLabelSchema>;

export const noLabels: Labels = { check: null, hindsight: null, review: null, grader: null, repair: null, widening: null, discovery: null, goal: null };

const common = {
  recordId: z.string().min(1),
  jobKind: z.enum(jobKinds),
  /** The workflow thread, eval run or grading session the job ran in. */
  threadId: z.string().min(1),
  contextHash: z.string().regex(/^[0-9a-f]{64}$/),
  promptVersion: z.string().min(1),
  agent: z.strictObject({ provider: z.enum(providers), model: z.string().nullable(), effort: z.enum(efforts) }),
  startedUtc: z.string(),
  finishedUtc: z.string(),
  durationMs: z.number().int().nonnegative(),
  usage: z.strictObject({
    inputTokens: z.number().int().nonnegative(), cachedInputTokens: z.number().int().nonnegative(),
    /** Absent in a record stored before it was kept, and for a provider that does not say. */
    cacheWriteTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative(), costUsd: z.number().nonnegative().nullable(),
  }).nullable(),
  result: z.strictObject({ status: z.enum(["succeeded", ...failureKinds]), message: z.string().nullable() }),
  output: z.unknown().nullable(),
};

/** One model job, in the schema every job kind shares. */
export const EvalRecordSchema = z.strictObject({
  schemaVersion: z.literal(2),
  ...common,
  origin: z.enum(origins),
  /** The goal the job worked for, or null for none; absent in a record stored before it was kept. */
  goal: z.string().min(1).nullable().optional(),
  /** A cluster, a graded record, a discovery thread (rank), a discovery target (scenario) the eval run a tuning proposal was made from, a step toward a goal, a repair of the workflow's own code, or the job kind, task kind or goal a retro looks back on. */
  subject: z.strictObject({ kind: z.enum(["discrepancy-cluster", "eval-record", "discovery-thread", "discovery-target", "eval-run", "goal-step", "self-repair", "job-kind", "task-kind", "goal"]), id: z.string().min(1) }),
  /** For a workflow challenge: the ID of the hypothesis record it challenged; null for every other job. */
  challenged: z.string().min(1).nullable().default(null),
  /** For a workflow diagnosis job: the number of the cluster's hypothesis it belongs to; absent in a record of the first hypothesis stored before there were several, and in every other job. */
  hypothesis: z.number().int().positive().optional(),
  labels: LabelsSchema,
});
export type EvalRecord = z.infer<typeof EvalRecordSchema>;

/** The first version: diagnosis jobs only, with the check label only. */
const EvalRecordV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  ...common,
  subject: z.strictObject({ kind: z.literal("discrepancy-cluster"), id: z.string().min(1) }),
  labels: z.strictObject({ check: z.enum(checkLabels).nullable() }),
});

/** Reads a stored record of either version; a version-1 record is a workflow job without the later labels. */
export function readRecord(value: unknown): EvalRecord {
  const version = (value as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version === 1) {
    const old = EvalRecordV1Schema.parse(value);
    return { ...old, schemaVersion: 2, origin: "workflow", challenged: null, labels: { ...noLabels, check: old.labels.check } };
  }
  return EvalRecordSchema.parse(value);
}

export function recordNamespace(jobKind: EvalRecord["jobKind"]): string[] {
  return ["eval-record", jobKind];
}

/**
 * The ID `<prefix>/<n>` of the next record of a subject's job kind, where the caller already lists attempts 1 to
 * `listed`, and the stored records after them that the caller never saw: a job that ended the run with `infra`
 * stored its record first, so only the store knows it.
 */
export async function nextRecordId(store: BaseStore, jobKind: EvalRecord["jobKind"], prefix: string, listed: number): Promise<{ recordId: string; attempt: number; unlisted: string[] }> {
  const unlisted: string[] = [];
  let attempt = listed + 1;
  for (;; attempt++) {
    const id = `${prefix}/${attempt}`;
    if ((await store.get(recordNamespace(jobKind), id)) === null) return { recordId: id, attempt, unlisted };
    unlisted.push(id);
  }
}

export async function putRecord(store: BaseStore, record: EvalRecord): Promise<void> {
  await store.put(recordNamespace(record.jobKind), record.recordId, EvalRecordSchema.parse(record));
}

export async function getRecord(store: BaseStore, jobKind: EvalRecord["jobKind"], recordId: string): Promise<EvalRecord> {
  const item = await store.get(recordNamespace(jobKind), recordId);
  if (item === null) throw new SetupError(`The eval record ${recordId} is not in the store.`);
  return readRecord(item.value);
}

/** The record of an ID, whatever its job kind; null when the store has none. */
export async function storedRecord(store: BaseStore, recordId: string): Promise<EvalRecord | null> {
  for (const jobKind of jobKinds) {
    const item = await store.get(recordNamespace(jobKind), recordId);
    if (item !== null) return readRecord(item.value);
  }
  return null;
}

/** The record of an ID, whatever its job kind; one the store does not have is a setup error. */
export async function findRecord(store: BaseStore, recordId: string): Promise<EvalRecord> {
  const record = await storedRecord(store, recordId);
  if (record === null) throw new SetupError(`The eval record ${recordId} is in no job kind's namespace of the store.`);
  return record;
}

/** Sets some labels of a stored record and leaves its other labels and fields as they are. */
export async function setLabels(store: BaseStore, record: Pick<EvalRecord, "jobKind" | "recordId">, labels: Partial<Labels>): Promise<EvalRecord> {
  const current = await getRecord(store, record.jobKind, record.recordId);
  const updated = { ...current, labels: { ...current.labels, ...labels } };
  await putRecord(store, updated);
  return updated;
}

/** Sets the check label of a stored record. */
export async function labelRecord(store: BaseStore, jobKind: EvalRecord["jobKind"], recordId: string, check: CheckLabel): Promise<void> {
  await setLabels(store, { jobKind, recordId }, { check });
}

/** Sets the check label of a stored record whose job kind is not known: the record says it, in its own namespace. */
export async function labelRecordById(store: BaseStore, recordId: string, check: CheckLabel): Promise<void> {
  const record = await findRecord(store, recordId);
  await labelRecord(store, record.jobKind, recordId, check);
}

/** Every stored record, of every job kind, in the store's order. */
export async function listRecords(store: BaseStore): Promise<EvalRecord[]> {
  const records: EvalRecord[] = [];
  const page = 200;
  for (let offset = 0; ; offset += page) {
    const items = await store.search(["eval-record"], { limit: page, offset });
    records.push(...items.map((item) => readRecord(item.value)));
    if (items.length < page) return records;
  }
}

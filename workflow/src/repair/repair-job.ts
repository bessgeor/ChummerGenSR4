import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { z } from "zod";
import { wasNotStarted, type AgentChoice, type AgentJob, type JobKind, type AgentResult, type AgentRunner } from "../agents/agent-job.js";
import { measuredDuration } from "../diagnosis/diagnosis-service.js";
import { getRecord, nextRecordId, noLabels, putRecord, recordNamespace, type EvalRecord } from "../evals/eval-record.js";
import { SetupError } from "../host/setup-error.js";
import type { AttemptProgress } from "./attempt-progress.js";

/** What every model job of one repair attempt shares. */
export type AttemptJobs = {
  readonly runner: AgentRunner;
  readonly store: BaseStore;
  readonly threadId: string;
  readonly clusterId: string;
  readonly contextHash: string;
  /** The goal the job works for, or null for none; absent when the thread does not say. */
  readonly goal?: string | null;
  readonly choice: AgentChoice;
  readonly now: () => Date;
  /** Whether the run budget is spent, asked when a job gets its place in the model pool. */
  readonly budgetSpent: () => boolean;
  /** Charges a finished job's model time to the thread while the job still holds its place. */
  readonly charge: (milliseconds: number) => void;
  readonly signal?: AbortSignal;
  /** The jobs of a repair attempt that finished; absent for jobs that belong to none. */
  readonly progress?: AttemptProgress;
};

/** One recorded repair job: its prompt, output schema, folders and record. */
export type RecordedJobSpec<T> = {
  /** The job's kind: a repair job unless it says otherwise, such as the review of a repair's change. */
  readonly kind?: JobKind;
  /** What the job works on: the attempt's cluster unless it says otherwise, as a step toward a goal does. */
  readonly subject?: EvalRecord["subject"];
  /** The job's provider, model and effort when they are not the attempt's, as a review's are not. */
  readonly choice?: AgentChoice;
  readonly label: string;
  readonly recordId: string;
  readonly promptVersion: string;
  readonly prompt: string;
  readonly images: readonly string[];
  readonly schema: z.ZodType<T>;
  readonly validate: (output: T) => readonly string[];
  readonly workspace: AgentJob<T>["workspace"];
  readonly web?: boolean;
  /** The job's time limit, asked when the job gets its place in the model pool, so time spent waiting for it is not given to it. */
  readonly timeoutMinutes: () => number;
  /** Whether the attempt's deadline passed while the job waited for its place; such a job does not start. */
  readonly expired?: () => boolean;
  readonly logFile: string;
  /** Makes the job's folders once it got its place and the budget allows it; the job's start is taken after it. */
  readonly stage: () => void;
  /** What the job changed that it may not change; anything makes its result `infra`. */
  readonly outside: () => Promise<string[]>;
};

/** A job that ran: its stored record and its result. */
export type RecordedJob<T> = { readonly record: EvalRecord; readonly result: AgentResult<T> };

/** The model time a result charges to the run budget: not a usage limit, and an infra failure ends the run. */
export function chargedMilliseconds(label: string, result: AgentResult<unknown>): number {
  return !result.ok && (result.failure.kind === "quota_exhausted" || result.failure.kind === "infra") ? 0 : measuredDuration(label, result);
}

/**
 * The ID of an attempt's job that ran. One that a usage limit stopped takes `<ID>/limit/<n>`, and one that an interrupted
 * run finished after such a stop moves to `<ID>/interrupted/<n>`: the job that the attempt goes on with has the ID.
 */
async function attemptRecordId({ store }: AttemptJobs, kind: JobKind, recordId: string, isLimited: boolean): Promise<string> {
  if (isLimited) return (await nextRecordId(store, kind, `${recordId}/limit`, 0)).recordId;
  if ((await store.get(recordNamespace(kind), recordId)) !== null) {
    const moved = await nextRecordId(store, kind, `${recordId}/interrupted`, 0);
    await putRecord(store, { ...(await getRecord(store, kind, recordId)), recordId: moved.recordId });
  }
  return recordId;
}

/**
 * Runs a repair job and stores its record, a failed one too; null when the budget or the deadline did not let it start. A job that
 * changed what it may not is `infra`, and an `infra` result ends the run as a setup error once it is recorded. A job that
 * finished before a usage limit stopped its attempt does not run again: it gives what its record holds.
 */
export async function runRecordedJob<T>(jobs: AttemptJobs, spec: RecordedJobSpec<T>): Promise<RecordedJob<T> | null> {
  const { progress } = jobs;
  const finished = progress?.finished<T>(spec.recordId) ?? null;
  if (finished !== null) return finished;
  let started = jobs.now();
  // The adapter reads the time limit when the job runs, after `mayStart` set it.
  const kind = spec.kind ?? "repair";
  const chosen = spec.choice ?? jobs.choice;
  const choice = { ...chosen, timeoutMinutes: chosen.timeoutMinutes };
  const ran = await jobs.runner.run<T>({
    kind, label: spec.label, prompt: spec.prompt, images: spec.images, schema: spec.schema, validate: spec.validate,
    workspace: spec.workspace, ...(spec.web === true ? { web: true } : {}), choice, logFile: spec.logFile,
    mayStart: () => {
      if (jobs.budgetSpent() || spec.expired?.() === true) return false;
      choice.timeoutMinutes = Math.min(chosen.timeoutMinutes, spec.timeoutMinutes());
      spec.stage();
      started = jobs.now();
      return true;
    },
    giveUpWaiting: () => jobs.budgetSpent() || spec.expired?.() === true,
    onResult: (outcome) => jobs.charge(chargedMilliseconds(spec.label, outcome)),
    ...(jobs.signal === undefined ? {} : { signal: jobs.signal }),
  });
  if (wasNotStarted(ran)) return null;
  // Only the job's own folder may change, whichever provider ran it.
  const outside = await spec.outside();
  const result: AgentResult<T> = outside.length === 0 ? ran
    : { ok: false, failure: { kind: "infra", message: `${spec.label}: the job changed what only its worktree's files may change: ${outside.join("; ")}.` }, usage: ran.usage, durationMs: ran.durationMs, sessionId: ran.sessionId };
  const isLimited = !result.ok && result.failure.kind === "quota_exhausted";
  const recordId = progress === undefined ? spec.recordId : await attemptRecordId(jobs, kind, spec.recordId, isLimited);
  const record: EvalRecord = {
    schemaVersion: 2, recordId, jobKind: kind, origin: "workflow", ...(jobs.goal === undefined ? {} : { goal: jobs.goal }), threadId: jobs.threadId, subject: spec.subject ?? { kind: "discrepancy-cluster", id: jobs.clusterId },
    challenged: null, contextHash: jobs.contextHash, promptVersion: spec.promptVersion,
    agent: { provider: chosen.provider, model: chosen.model, effort: chosen.effort },
    startedUtc: started.toISOString(), finishedUtc: jobs.now().toISOString(), durationMs: measuredDuration(spec.label, result), usage: result.usage,
    result: result.ok ? { status: "succeeded", message: null } : { status: result.failure.kind, message: result.failure.message },
    output: result.ok ? result.output : null, labels: noLabels,
  };
  await putRecord(jobs.store, record);
  if (!result.ok && result.failure.kind === "infra") throw new SetupError(`${spec.label} failed: ${result.failure.message} (record ${recordId})`);
  if (!isLimited) progress?.finish(record);
  return { record, result };
}

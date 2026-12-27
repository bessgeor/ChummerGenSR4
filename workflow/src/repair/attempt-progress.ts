import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { AgentResult, AgentUsage } from "../agents/agent-job.js";
import { findRecord, type EvalRecord } from "../evals/eval-record.js";

/** What a job left: the commit it started from, and the commit of what it left (null: nothing). */
export type KeptChange = { readonly start: string; readonly commit: string | null };

/** An attempt that a usage limit stopped; checkpointed, so that it goes on after a restart too. */
export type ParkedAttempt = {
  readonly attempt: number;
  readonly recordId: string;
  /** How much of the deadline had passed when the last job finished. */
  readonly usedMs: number;
  /** The records of the jobs that finished; none of them runs again. */
  readonly records: readonly string[];
  /** What the writing jobs left, by the record of the try or of the subtask. */
  readonly changes: Readonly<Record<string, KeptChange>>;
};

/** The result a finished job had, from its record. */
function resultOf<T>(record: EvalRecord): AgentResult<T> {
  const { durationMs, result, output } = record;
  const usage = record.usage as AgentUsage | null;
  const rest = { usage, durationMs, sessionId: null };
  if (result.status === "succeeded") return { ok: true, output: output as T, ...rest };
  return { ok: false, failure: { kind: result.status, message: result.message ?? "" }, ...rest };
}

/** The finished jobs of an attempt: those before the usage limit it goes on from, and its own. */
export class AttemptProgress {
  private readonly records = new Map<string, EvalRecord>();
  private readonly changes: Map<string, KeptChange>;
  private charged = 0;
  private lastFinished: number | null = null;

  private constructor(kept: ParkedAttempt | null, records: readonly EvalRecord[]) {
    for (const record of records) this.records.set(record.recordId, record);
    this.changes = new Map(Object.entries(kept?.changes ?? {}));
  }

  static async from(store: BaseStore, kept: ParkedAttempt | null): Promise<AttemptProgress> {
    const records = await Promise.all((kept?.records ?? []).map((id) => findRecord(store, id)));
    return new AttemptProgress(kept, records);
  }

  /** The model time of the jobs that finished since the attempt started or went on. */
  get chargedMs(): number {
    return this.charged;
  }

  /** A job that finished already, or null when it is still to run. */
  finished<T>(recordId: string): { record: EvalRecord; result: AgentResult<T> } | null {
    const record = this.records.get(recordId);
    return record === undefined ? null : { record, result: resultOf<T>(record) };
  }

  /** Takes a job that ran to its end; one that a usage limit stopped is to run again. */
  finish(record: EvalRecord): void {
    this.records.set(record.recordId, record);
    this.charged += record.durationMs;
    this.lastFinished = Math.max(this.lastFinished ?? 0, Date.parse(record.finishedUtc));
  }

  change(recordId: string): KeptChange | null {
    return this.changes.get(recordId) ?? null;
  }

  keep(recordId: string, change: KeptChange): void {
    this.changes.set(recordId, change);
  }

  /** What the attempt goes on from; `usedUntil` says how much of the deadline a time leaves used. */
  parked(
    attempt: Pick<ParkedAttempt, "attempt" | "recordId">,
    usedUntil: (time: number | null) => number,
  ): ParkedAttempt {
    return {
      ...attempt,
      usedMs: usedUntil(this.lastFinished),
      records: [...this.records.keys()],
      changes: Object.fromEntries(this.changes),
    };
  }
}

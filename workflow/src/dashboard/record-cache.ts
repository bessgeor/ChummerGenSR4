import { listRecords, type EvalRecord } from "../evals/eval-record.js";
import type { SqliteStore } from "../store/sqlite-store.js";
import type { StatRecord } from "./stage-stats.js";

/** The parts of an eval record the stats use. */
export function statRecord({ recordId, jobKind, origin, threadId, subject, durationMs, result, output, labels }: EvalRecord): StatRecord {
  return {
    recordId, jobKind, origin, threadId, subject: subject.id, durationMs, succeeded: result.status === "succeeded",
    abstained: (output as { readonly outcome?: unknown } | null)?.outcome === "abstain",
    labels: { check: labels.check, repair: labels.repair?.outcome ?? null, widening: labels.widening?.outcome ?? null, discovery: labels.discovery?.outcome ?? null, goal: labels.goal?.outcome ?? null },
  };
}

/** What `part` keeps of each eval record, read again only when another process changed the store. */
function cachedReader<T>(store: SqliteStore, part: (record: EvalRecord) => T): () => Promise<readonly T[]> {
  let kept: { readonly version: number; readonly records: readonly T[] } | null = null;
  return async () => {
    const version = store.version();
    if (kept?.version === version) return kept.records;
    const records = (await listRecords(store)).map(part);
    kept = { version, records };
    return records;
  };
}

/** The eval records the stats use. */
export const recordReader = (store: SqliteStore) => cachedReader(store, statRecord);

/** Whole eval records but for the agents' answers, which would fill the dashboard's memory. */
export const answerlessReader = (store: SqliteStore) =>
  cachedReader(store, (record): EvalRecord => ({ ...record, output: null }));

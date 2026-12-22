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

/** The eval records the stats use, without the agents' answers, read again only when another process changed the store. */
export function recordReader(store: SqliteStore): () => Promise<readonly StatRecord[]> {
  let kept: { readonly version: number; readonly records: readonly StatRecord[] } | null = null;
  return async () => {
    const version = store.version();
    if (kept?.version === version) return kept.records;
    const records = (await listRecords(store)).map(statRecord);
    kept = { version, records };
    return records;
  };
}

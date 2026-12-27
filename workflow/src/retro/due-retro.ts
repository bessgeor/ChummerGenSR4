import type { JobKind } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";
import type { HarnessSettings } from "../harness-settings.js";
import { newRuns, nextRetroOf, retrosOf } from "./retro-history.js";
import { maySee } from "./retro-job.js";
import type { RetroDocument } from "./retro-schemas.js";
import { runCounts } from "./run-counts.js";
import type { RunEnds } from "./run-ends.js";

/** How long after a retro without a valid answer the loop starts none of that job kind. */
export const restAfterFailureMilliseconds = 24 * 60 * 60_000;

/** The job kinds whose last retros were paid for and gave no valid answer a short while ago. */
function failedLately(records: readonly EvalRecord[], now: Date): ReadonlySet<string> {
  const failed = records.filter(
    ({ jobKind, result, finishedUtc }) =>
      jobKind === "retro" &&
      // The others were cut short, or gave their answer.
      ["invalid_output", "refused", "timeout"].includes(result.status) &&
      now.getTime() - Date.parse(finishedUtc) < restAfterFailureMilliseconds,
  );
  return new Set(failed.map((record) => record.subject.id));
}

/**
 * The job kind whose retro the loop starts next, or null when none is due. The kind that waited the
 * longest for one goes first, so that a kind with many runs does not hold up the others.
 */
export function dueRetro(
  records: readonly EvalRecord[],
  ends: RunEnds,
  settings: HarnessSettings,
  retros: readonly RetroDocument[],
  now: Date,
): JobKind | null {
  const failed = failedLately(records, now);
  const due = runCounts(records, ends, now)
    .filter((counts) => counts.counted.length >= nextRetroOf(counts, settings, retros))
    .filter((counts) => !failed.has(counts.jobKind) && newRuns(counts, retros).some(maySee))
    .map(({ jobKind }) => ({ jobKind, last: retrosOf(retros, jobKind).at(-1)?.endedUtc ?? "" }))
    .sort((left, right) => left.last.localeCompare(right.last));
  return due[0]?.jobKind ?? null;
}

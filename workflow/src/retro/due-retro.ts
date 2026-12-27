import type { EvalRecord } from "../evals/eval-record.js";
import type { HarnessSettings } from "../harness-settings.js";
import { maySee } from "./look-back.js";
import { newPieces, nextRetroOf, retrosOf } from "./retro-history.js";
import type { RetroDocument } from "./retro-schemas.js";
import { runCounts, type Counts } from "./run-counts.js";
import type { RunEnds } from "./run-ends.js";
import type { RetroTopic } from "./task-kinds.js";
import { taskCounts, type Task } from "./tasks.js";

/** How long after a retro without a valid answer the loop starts none of that kind. */
export const restAfterFailureMilliseconds = 24 * 60 * 60_000;

/** The kinds whose last retros were paid for and gave no valid answer a short while ago. */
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
 * The kind of job or task whose retro the loop starts next, or null when none is due. The kind that
 * waited the longest for one goes first, so that one with many runs does not hold up the others.
 */
export function dueRetro(
  records: readonly EvalRecord[],
  ends: RunEnds,
  settings: HarnessSettings,
  retros: readonly RetroDocument[],
  now: Date,
): RetroTopic | null {
  const failed = failedLately(records, now);
  const isDue = <T extends EvalRecord | Task>(counts: Counts<RetroTopic, T>): boolean =>
    counts.counted.length >= nextRetroOf(counts, settings, retros) &&
    !failed.has(counts.topic) &&
    newPieces(counts, retros).some((piece: EvalRecord | Task) =>
      "jobs" in piece ? piece.jobs.some(maySee) : maySee(piece),
    );
  const due = [
    ...runCounts(records, ends, now).filter(isDue),
    ...taskCounts(records, ends, now).filter(isDue),
  ]
    .map(({ topic }) => ({ topic, last: retrosOf(retros, topic).at(-1)?.endedUtc ?? "" }))
    .sort((left, right) => left.last.localeCompare(right.last));
  return due[0]?.topic ?? null;
}

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { acquireExclusiveLock } from "../host/exclusive-lock.js";
import { SetupError } from "../host/setup-error.js";
import { AttemptsDocumentSchema, type Attempt, type AttemptOutcome, type AttemptsDocument } from "./attempts-document.js";
import type { Ranking } from "./job-schemas.js";

export function emptyAttempts(): AttemptsDocument {
  return { schemaVersion: 1, sources: {} };
}

/** The attempts file, or an empty document when it does not exist; one that cannot be read or breaks its schema is a setup error. */
export function readAttempts(path: string): AttemptsDocument {
  if (!existsSync(path)) return emptyAttempts();
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new SetupError(`${path} cannot be read: ${(error as Error).message}`);
  }
  const parsed = AttemptsDocumentSchema.safeParse(value);
  if (!parsed.success) throw new SetupError(`The attempts file ${path} is invalid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

function sortedRecord<T>(record: Readonly<Record<string, T>>): Record<string, T> {
  return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]!]));
}

/** The document with its sources and targets in key order, as the attempts file holds it. */
export function sortedAttempts(document: AttemptsDocument): AttemptsDocument {
  return { ...document, sources: sortedRecord(Object.fromEntries(Object.entries(document.sources).map(([source, targets]) => [source, sortedRecord(targets)]))) };
}

/** Writes the attempts file through a temporary file and a rename, its sources and targets in key order. */
export function writeAttempts(path: string, document: AttemptsDocument): void {
  const sorted = sortedAttempts(AttemptsDocumentSchema.parse(document));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, `${JSON.stringify(sorted, null, 2)}\n`);
  renameSync(`${path}.tmp`, path);
}

/** How long a change of the attempts file waits for another discovery's, which holds the lock for one read and one write. */
const lockWaitMilliseconds = 5000;

/**
 * Reads the attempts file, changes it and writes it back while holding its lock, so that discoveries registering at the same
 * time keep each other's attempts. Returns the document written; a lock not released in time is a setup error.
 */
export function updateAttempts(
  paths: { readonly attempts: string; readonly attemptsLock: string }, change: (document: AttemptsDocument) => AttemptsDocument, waitMilliseconds = lockWaitMilliseconds,
): AttemptsDocument {
  const release = acquireExclusiveLock(paths.attemptsLock, "Another discovery is changing the attempts file", waitMilliseconds);
  try {
    const document = change(readAttempts(paths.attempts));
    writeAttempts(paths.attempts, document);
    return document;
  } finally {
    release();
  }
}

/** The attempts of each target recorded for a source; a target without attempts is absent. */
export function attemptsFor(document: AttemptsDocument, sourceSha256: string): Readonly<Record<string, readonly Attempt[]>> {
  return document.sources[sourceSha256] ?? {};
}

/**
 * The document with a thread's attempts for a source: the thread's attempts recorded before (by a register step that ran
 * again) are replaced, every other attempt is kept.
 */
export function recordAttempts(
  document: AttemptsDocument, sourceSha256: string, thread: string, attempts: readonly { readonly target: string; readonly outcome: AttemptOutcome }[], attemptedUtc: string,
): AttemptsDocument {
  const targets: Record<string, Attempt[]> = {};
  for (const [target, existing] of Object.entries(attemptsFor(document, sourceSha256))) {
    const kept = existing.filter((attempt) => attempt.thread !== thread);
    if (kept.length > 0) targets[target] = kept;
  }
  for (const attempt of attempts) (targets[attempt.target] ??= []).push({ outcome: attempt.outcome, thread, attemptedUtc });
  const sources = { ...document.sources };
  if (Object.keys(targets).length > 0) sources[sourceSha256] = targets;
  else delete sources[sourceSha256];
  return { ...document, sources };
}

const byId = (left: Ranking, right: Ranking) => (left.targetId < right.targetId ? -1 : left.targetId > right.targetId ? 1 : 0);

/**
 * The rankings a selection may take, in the order it takes them: not infeasible; untried targets first by score, then tried
 * ones by score and fewest attempts; ties by target ID.
 */
export function selectableRankings(rankings: readonly Ranking[], attempts: Readonly<Record<string, readonly Attempt[]>> = {}): Ranking[] {
  const count = (ranking: Ranking) => attempts[ranking.targetId]?.length ?? 0;
  return rankings.filter((ranking) => ranking.feasibility !== "infeasible")
    .sort((left, right) => Number(count(left) > 0) - Number(count(right) > 0) || right.score - left.score || count(left) - count(right) || byId(left, right));
}

/** The targets a rank did not call infeasible and that have no attempt: what a discovery on this source has yet to try. */
export function feasibleUntried(rankings: readonly Ranking[], attempts: Readonly<Record<string, readonly Attempt[]>>): string[] {
  return rankings.filter((ranking) => ranking.feasibility !== "infeasible" && (attempts[ranking.targetId]?.length ?? 0) === 0).map((ranking) => ranking.targetId).sort();
}

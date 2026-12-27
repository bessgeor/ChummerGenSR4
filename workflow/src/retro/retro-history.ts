import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { JobKind } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { retroNumbers, type HarnessSettings } from "../harness-settings.js";
import type { WorkflowPaths } from "../paths.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { RetroDocumentSchema, type RetroDocument } from "./retro-schemas.js";
import { nextRetroAt, type RunCounts } from "./run-counts.js";

const retrosFolder = (paths: WorkflowPaths): string => join(paths.repositoryRoot, "out", "retro");

/** The folder of one retro: `retro.json` and its job's logs. */
export const retroFolder = (paths: WorkflowPaths, retroId: string): string =>
  join(retrosFolder(paths), retroId);

const documentName = "retro.json";

export function writeRetro(paths: WorkflowPaths, retro: RetroDocument): void {
  const path = join(retroFolder(paths, retro.retroId), documentName);
  writeDocument(path, RetroDocumentSchema.parse(retro));
}

/** All retros that ended with an answer, the oldest first. */
export function readRetros(paths: WorkflowPaths): RetroDocument[] {
  const folder = retrosFolder(paths);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .map((retroId) => join(folder, retroId, documentName))
    .filter((path) => existsSync(path))
    .map((path) => readDocument(path, RetroDocumentSchema))
    .sort((left, right) => left.endedUtc.localeCompare(right.endedUtc));
}

/** The retros the harness made of a job kind; trials are left out. */
export const retrosOf = (
  retros: readonly RetroDocument[],
  jobKind: JobKind,
): readonly RetroDocument[] =>
  retros.filter((retro) => retro.jobKind === jobKind && !retro.trial);

/** The counted runs that no retro has looked back on, the oldest first. */
export function newRuns(counts: RunCounts, retros: readonly RetroDocument[]): EvalRecord[] {
  const last = retrosOf(retros, counts.jobKind).at(-1);
  if (last === undefined) return [...counts.counted];
  return counts.counted.filter(
    (run) => run.finishedUtc > last.lastUtc || last.open.includes(run.recordId),
  );
}

/** At how many counted runs the next retro of a job kind is due; it is when that many count. */
export function nextRetroOf(
  counts: RunCounts,
  settings: HarnessSettings,
  retros: readonly RetroDocument[],
): number {
  const last = counts.counted.length - newRuns(counts, retros).length;
  return nextRetroAt(retroNumbers(settings, counts.jobKind), last);
}

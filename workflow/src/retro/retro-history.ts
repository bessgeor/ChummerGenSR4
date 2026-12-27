import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { retroNumbers, type HarnessSettings } from "../harness-settings.js";
import type { WorkflowPaths } from "../paths.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { RetroDocumentSchema, type RetroDocument } from "./retro-schemas.js";
import { nextRetroAt, type Counts } from "./run-counts.js";
import type { RetroSubject, RetroTopic } from "./task-kinds.js";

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

/** The retros the harness made of a kind of job or task or of a goal; trials are left out. */
export const retrosOf = (
  retros: readonly RetroDocument[],
  topic: RetroSubject,
): readonly RetroDocument[] =>
  retros.filter((retro) => retro.topic === topic && !retro.trial);

/** A run or a task as its counts have it. */
type Piece = { readonly finishedUtc: string } & (
  | { readonly recordId: string }
  | { readonly id: string }
);

/** The name a retro keeps of a run or a task. */
export const pieceId = (piece: Piece): string => ("id" in piece ? piece.id : piece.recordId);

/** The counted runs or tasks that no retro has looked back on, the oldest first. */
export function newPieces<T extends Piece>(
  counts: Counts<RetroTopic, T>,
  retros: readonly RetroDocument[],
): T[] {
  const last = retrosOf(retros, counts.topic).at(-1);
  if (last === undefined) return [...counts.counted];
  return counts.counted.filter(
    (piece) => piece.finishedUtc > last.lastUtc || last.open.includes(pieceId(piece)),
  );
}

/** At how many counted runs or tasks the next retro of their kind is due. */
export function nextRetroOf<T extends Piece>(
  counts: Counts<RetroTopic, T>,
  settings: HarnessSettings,
  retros: readonly RetroDocument[],
): number {
  const last = counts.counted.length - newPieces(counts, retros).length;
  return nextRetroAt(retroNumbers(settings, counts.topic), last);
}

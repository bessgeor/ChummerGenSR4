import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { discoveryPaths } from "../discovery/discovery-paths.js";
import type { EvalRecord } from "../evals/eval-record.js";
import type { WorkflowPaths } from "../paths.js";
import { retroFolder } from "./retro-history.js";

/** A longer line of a log, such as one with a picture or a whole file, is cut to this. */
const longestLine = 4_000;

/** The folders named `logs` in a folder, up to three levels down: beyond are a job's own files. */
function logFolders(folder: string, levels = 3): string[] {
  if (levels === 0 || !existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap(({ name }) =>
      name === "logs" ? [join(folder, name)] : logFolders(join(folder, name), levels - 1),
    );
}

/**
 * The logs of a run: of its answers and of a second try on another backend, which is where the
 * work is when the first one could not run it. Every job names its log after its record.
 */
export function runLogs(paths: WorkflowPaths, record: EvalRecord): string[] {
  const { threadId, recordId, jobKind } = record;
  const isTuning = jobKind === "tune";
  const folders = isTuning
    ? [join(paths.evalsFolder, "tuning", "logs")].filter((folder) => existsSync(folder))
    : [
        paths.threadFolder(threadId),
        discoveryPaths(paths.repositoryRoot).thread(threadId).root,
        join(paths.repositoryRoot, "out", "self", threadId),
        retroFolder(paths, threadId),
      ].flatMap((folder) => logFolders(folder));
  const parts = recordId.slice(threadId.length + 1).split("/");
  const name = isTuning
    ? `${threadId}-${parts.at(-1)}`
    : parts.join("-").replace(/[^A-Za-z0-9._-]+/g, "_");
  const isOwn = (file: string) =>
    file.startsWith(name) &&
    /^(?:-fallback)?(?:-answer-\d+)?\.jsonl$/.test(file.slice(name.length));
  return folders.flatMap((folder) =>
    readdirSync(folder)
      .filter(isOwn)
      .sort()
      .map((file) => join(folder, file)),
  );
}

const shortLines = (text: string): string =>
  text
    .split("\n")
    .map((line) =>
      line.length <= longestLine
        ? line
        : `${line.slice(0, longestLine)} [${line.length - longestLine} characters cut]`,
    )
    .join("\n");

/** Copies a run's record and logs into a new folder. */
export function copyRun(paths: WorkflowPaths, record: EvalRecord, folder: string): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "record.json"), `${JSON.stringify(record, null, 2)}\n`);
  runLogs(paths, record).forEach((log, index) =>
    writeFileSync(join(folder, `log-${index + 1}.jsonl`), shortLines(readFileSync(log, "utf8"))),
  );
}

// The retros of the harness's model jobs, made on this machine while a thread of the loop runs.
import { existsSync } from "node:fs";
import type { JobKind } from "../agents/agent-job.js";
import { readRecord, type EvalRecord } from "../evals/eval-record.js";
import { readHarnessSettings } from "../harness-settings.js";
import type { WorkflowPaths } from "../paths.js";
import { dueRetro } from "../retro/due-retro.js";
import { readRetros } from "../retro/retro-history.js";
import { runRetro, type RetroHost } from "../retro/retro-job.js";
import { recordedEnds } from "../retro/run-ends.js";
import { SqliteStore } from "../store/sqlite-store.js";
import type { BesideJob, BesideResult } from "./beside-round.js";

/** All records of model jobs, read in one step. */
function storedRecords(path: string): EvalRecord[] {
  if (!existsSync(path)) return [];
  const store = new SqliteStore(path);
  try {
    return store.items(["eval-record"]).map((item) => readRecord(item.value));
  } finally {
    store.close();
  }
}

/** Runs the retro of a job kind over the runs recorded by now. */
export async function retroBeside(host: RetroHost, jobKind: JobKind): Promise<BesideResult> {
  const result = await runRetro(host, {
    jobKind,
    records: storedRecords(host.paths.store),
    model: null,
    before: null,
    sourceFolder: null,
  });
  if (!result.ok) return { reason: `the retro of ${jobKind} gave no valid answer` };
  const { answer, retroId } = result.retro;
  return { reason: `${retroId} of ${jobKind} has ${answer.findings.length} findings` };
}

/** The retro that is due, or null. `run` gives it what it uses of the machine. */
export function retroWork(
  paths: WorkflowPaths,
  now: () => Date,
  run: (jobKind: JobKind, ending: AbortSignal) => Promise<BesideResult>,
): BesideJob | null {
  const jobKind = dueRetro(
    storedRecords(paths.store),
    recordedEnds(paths),
    readHarnessSettings(),
    readRetros(paths),
    now(),
  );
  if (jobKind === null) return null;
  return {
    reason: `a retro of ${jobKind} is due`,
    run: (ending) => run(jobKind, ending),
  };
}

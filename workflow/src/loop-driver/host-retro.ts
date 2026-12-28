// The retros of the harness's jobs and tasks, made on this machine while a thread of the loop runs.
import { existsSync } from "node:fs";
import { readRecord, type EvalRecord } from "../evals/eval-record.js";
import { goalsEndedHere } from "../goal/goals-here.js";
import { readHarnessSettings } from "../harness-settings.js";
import type { WorkflowPaths } from "../paths.js";
import { dueRetro } from "../retro/due-retro.js";
import { readRetros } from "../retro/retro-history.js";
import { runRetro, type RetroHost } from "../retro/retro-job.js";
import { recordedEnds } from "../retro/run-ends.js";
import { recordedGoals } from "../retro/run-goals.js";
import type { RetroSubject } from "../retro/task-kinds.js";
import { SqliteStore } from "../store/sqlite-store.js";
import type { BesideJob, BesideResult } from "./beside-round.js";

/** All records of model jobs, read in one step. */
export function storedRecords(path: string): EvalRecord[] {
  if (!existsSync(path)) return [];
  const store = new SqliteStore(path);
  try {
    return store.items(["eval-record"]).map((item) => readRecord(item.value));
  } finally {
    store.close();
  }
}

/** Runs the retro of a kind of job or task, or of a goal, over what is recorded by now. */
export async function retroBeside(host: RetroHost, topic: RetroSubject): Promise<BesideResult> {
  const result = await runRetro(host, {
    topic,
    records: storedRecords(host.paths.store),
    model: null,
    before: null,
    sourceFolder: null,
  });
  if (!result.ok) return { reason: `the retro of ${topic} gave no valid answer` };
  const { answer, retroId } = result.retro;
  return { reason: `${retroId} of ${topic} has ${answer.findings.length} findings` };
}

/** The retro that is due, or null. `run` gives it what it uses of the machine. */
export function retroWork(
  paths: WorkflowPaths,
  now: () => Date,
  run: (topic: RetroSubject, ending: AbortSignal) => Promise<BesideResult>,
): BesideJob | null {
  const topic = dueRetro(
    storedRecords(paths.store),
    recordedEnds(paths),
    readHarnessSettings(),
    readRetros(paths),
    now(),
    { ended: goalsEndedHere(paths), of: recordedGoals(paths) },
  );
  if (topic === null) return null;
  return {
    kind: "retro",
    reason: `a retro of ${topic} is due`,
    run: (ending) => run(topic, ending),
  };
}

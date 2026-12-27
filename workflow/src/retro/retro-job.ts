import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  wasNotStarted,
  type AgentResult,
  type JobKind,
  type NotStarted,
} from "../agents/agent-job.js";
import type { EvalContext } from "../evals/eval-context.js";
import { nextRecordId, noLabels, putRecord, type EvalRecord } from "../evals/eval-record.js";
import { evaluatedJobKinds } from "../evals/evaluated-job-kinds.js";
import { partitionOf } from "../evals/dataset.js";
import { newThreadId } from "../graph/run-workflow.js";
import { removalFailure } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { readAbilities } from "../self/ability-history.js";
import { readRepairs } from "../self/failure.js";
import {
  autoDatasetSeed,
  autoDatasetTestPercent,
  partitionKeyOf,
} from "../tuning/auto-dataset.js";
import { jobsAfter } from "./downstream.js";
import { newRuns, readRetros, retroFolder, retrosOf, writeRetro } from "./retro-history.js";
import { retroPrompt, retroPromptVersion } from "./retro-prompt.js";
import {
  RetroOutputSchema,
  validateRetro,
  type RetroDocument,
  type RetroOutput,
} from "./retro-schemas.js";
import { runCounts } from "./run-counts.js";
import { recordedEnds } from "./run-ends.js";
import { copyRun } from "./run-files.js";
import { rowsToRead, rowTotals, runRows, type RunRow, type WorkOutcome } from "./run-table.js";

/** How many runs the table holds at most, the newest ones. */
const maximumRows = 100;
/** How many of them the job gets in full. */
const maximumRead = 8;
/** How many of the jobs after such a run it gets in full. */
const maximumAfter = 4;

/** What a retro uses of the machine. */
export type RetroHost = Pick<
  EvalContext,
  "paths" | "store" | "agents" | "agentSettings" | "quota" | "createScratchFolder" | "now" | "log"
> & { readonly signal?: AbortSignal };

export type RetroRequest = {
  readonly jobKind: JobKind;
  readonly records: readonly EvalRecord[];
  /** Another model than the settings', for a trial. */
  readonly model: string | null;
  /** Only runs and jobs that finished before this time, for a trial. */
  readonly before: string | null;
  /** For a trial of old runs, the code from their time that the model reads instead of today's. */
  readonly sourceFolder: string | null;
};

export type RetroResult =
  | { readonly ok: true; readonly retro: RetroDocument }
  | { readonly ok: false; readonly message: string };

/**
 * Whether a retro may see a record. Tuning tests its candidates on the hidden half of the subjects
 * of the kinds it measures: what a retro learned from those would make that test worthless.
 */
export function maySee(record: EvalRecord): boolean {
  if (!(evaluatedJobKinds as readonly string[]).includes(record.jobKind)) return true;
  const key = partitionKeyOf(record);
  return partitionOf(autoDatasetSeed, key, autoDatasetTestPercent) === "development";
}

/** What became by a time of the repairs and abilities of the harness's own code, by thread. */
function selfWork(
  host: RetroHost,
  before: string | null,
): (record: EvalRecord) => WorkOutcome | null {
  const folder = join(host.paths.repositoryRoot, "out", "self");
  const outcomes = new Map<string, WorkOutcome & { readonly endedUtc: string | null }>([
    ...readRepairs(folder).map((repair) => [repair.repairId, repair] as const),
    ...readAbilities(folder).map((ability) => [ability.abilityId, ability] as const),
  ]);
  return (record) => {
    const work = outcomes.get(record.threadId);
    const isKnown = before === null || (work?.endedUtc ?? before) < before;
    return work === undefined || !isKnown ? null : { outcome: work.outcome, reason: work.reason };
  };
}

/** What the job looks back on, worked out by the program. */
function lookBack(host: RetroHost, request: RetroRequest) {
  const { jobKind, before } = request;
  const records = request.records.filter(
    (record) => before === null || record.finishedUtc < before,
  );
  const retros = readRetros(host.paths).filter(
    (retro) => before === null || retro.endedUtc < before,
  );
  // A trial of the past takes what followed until then, though the work may still go on today.
  const ends = before === null ? recordedEnds(host.paths) : () => true;
  const counts = runCounts(records, ends, host.now()).find((found) => found.jobKind === jobKind)!;
  const isNew = before === null ? newRuns(counts, retros) : counts.counted;
  const visible = records.filter(maySee);
  const runs = isNew.filter(maySee).slice(-maximumRows);
  if (runs.length === 0)
    throw new SetupError(`There are no new runs of ${jobKind} jobs a retro can look back on.`);
  const rows = runRows(runs, visible, selfWork(host, before));
  return {
    rows,
    runOf: new Map(rows.map((row, index) => [row.run, runs[index]!])),
    read: rowsToRead(rows, maximumRead),
    visible,
    earlier: retrosOf(retros, jobKind).map(({ endedUtc, answer }) => ({ endedUtc, ...answer })),
    lastUtc: isNew.at(-1)!.finishedUtc,
    open: counts.open.map((record) => record.recordId),
  };
}
type LookBack = ReturnType<typeof lookBack>;

const jsonLines = (rows: readonly RunRow[]): string =>
  rows.map((row) => `${JSON.stringify(row)}\n`).join("");

/** Writes the job's folder: the numbers, the table, and copies of the runs it reads in full. */
function writeContext(host: RetroHost, folder: string, look: LookBack): void {
  mkdirSync(folder, { recursive: true });
  const write = (name: string, value: unknown) =>
    writeFileSync(join(folder, name), `${JSON.stringify(value, null, 2)}\n`);
  write("totals.json", rowTotals(look.rows));
  write("earlier.json", look.earlier);
  writeFileSync(join(folder, "runs.jsonl"), jsonLines(look.rows));
  for (const { run } of look.read) {
    const record = look.runOf.get(run)!;
    const target = join(folder, "runs", run);
    copyRun(host.paths, record, target);
    jobsAfter(record, look.visible)
      .slice(0, maximumAfter)
      .forEach((next, index) =>
        copyRun(host.paths, next, join(target, `after-${index + 1}-${next.jobKind}`)),
      );
  }
}

/** Runs one retro of a job kind and stores what it found; a usage limit waits and runs it again. */
export async function runRetro(host: RetroHost, request: RetroRequest): Promise<RetroResult> {
  const { jobKind } = request;
  const look = lookBack(host, request);
  const settings = host.agentSettings();
  const choice = {
    ...settings.jobs.retro,
    ...(request.model === null ? {} : { model: request.model }),
  };
  const retroId = newThreadId(host.now(), "retro");
  const label = `retro ${jobKind}`;
  const sourceFolders =
    request.sourceFolder === null
      ? ["workflow", "parity"].map((part) => join(host.paths.harnessRoot, part, "src"))
      : [request.sourceFolder];
  const names = new Set(look.runOf.keys());
  const seen = createHash("sha256").update(jsonLines(look.rows)).digest("hex");
  for (;;) {
    const { recordId, attempt } = await nextRecordId(host.store, "retro", `${retroId}/retro`, 0);
    const scratch = host.createScratchFolder("workflow-retro-");
    const folder = join(scratch.path, "context");
    let started = host.now();
    let result: AgentResult<RetroOutput> | NotStarted;
    const model = choice.model ?? "default model";
    host.log(`${label}: ${names.size} runs, ${look.read.length} of them in full, on ${model}.`);
    try {
      result = await host.agents(settings).run<RetroOutput>({
        kind: "retro",
        label,
        choice,
        images: [],
        prompt: retroPrompt(jobKind, folder, sourceFolders),
        schema: RetroOutputSchema,
        validate: (output) => validateRetro(output, jobKind, names),
        workspace: { folder, readOnly: sourceFolders },
        logFile: join(retroFolder(host.paths, retroId), "logs", `retro-${attempt}.jsonl`),
        mayStart: () => {
          writeContext(host, folder, look);
          started = host.now();
          return true;
        },
        ...(host.signal === undefined ? {} : { signal: host.signal }),
      });
    } catch (error) {
      const leftover = removalFailure(scratch);
      if (leftover !== null) host.log(`${label}: ${leftover.message}`);
      throw error;
    }
    const leftover = removalFailure(scratch);
    if (wasNotStarted(result)) throw leftover ?? new Error(`${label} was not started.`);
    await putRecord(host.store, {
      schemaVersion: 2,
      recordId,
      jobKind: "retro",
      origin: "workflow",
      threadId: retroId,
      subject: { kind: "job-kind", id: jobKind },
      challenged: null,
      contextHash: seen,
      promptVersion: retroPromptVersion,
      agent: { provider: choice.provider, model: choice.model, effort: choice.effort },
      startedUtc: started.toISOString(),
      finishedUtc: host.now().toISOString(),
      durationMs: Math.max(0, Math.round(result.durationMs)),
      usage: result.usage,
      result: result.ok
        ? { status: "succeeded", message: null }
        : { status: result.failure.kind, message: result.failure.message },
      output: result.ok ? result.output : null,
      labels: noLabels,
    });
    if (leftover !== null) throw leftover;
    if (result.ok) {
      host.quota.reset();
      const retro: RetroDocument = {
        schemaVersion: 1,
        retroId,
        jobKind,
        trial: [request.model, request.before, request.sourceFolder].some((own) => own !== null),
        endedUtc: host.now().toISOString(),
        record: recordId,
        lastUtc: look.lastUtc,
        open: look.open,
        runs: Object.fromEntries([...look.runOf].map(([run, record]) => [run, record.recordId])),
        read: look.read.map((row) => row.run),
        answer: result.output,
      };
      writeRetro(host.paths, retro);
      return { ok: true, retro };
    }
    const { kind, message } = result.failure;
    host.log(`${label}: ${kind}: ${message}`);
    if (kind === "quota_exhausted") {
      await host.quota.wait([host.quota.processId], host.signal);
      continue;
    }
    if (kind === "infra" || kind === "timeout")
      throw new SetupError(`${label} failed: ${message} (record ${recordId})`);
    return { ok: false, message: `${kind}: ${message} (record ${recordId})` };
  }
}

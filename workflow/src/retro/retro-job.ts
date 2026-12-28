import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  wasNotStarted,
  type AgentResult,
  type NotStarted,
} from "../agents/agent-job.js";
import type { EvalContext } from "../evals/eval-context.js";
import { nextRecordId, noLabels, putRecord, type EvalRecord } from "../evals/eval-record.js";
import { newThreadId } from "../graph/run-workflow.js";
import { removalFailure } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { jsonLines, lookBack, writeLookBack } from "./look-back.js";
import { retroFolder, writeRetro } from "./retro-history.js";
import { retroPrompt, retroPromptVersion } from "./retro-prompt.js";
import {
  RetroOutputSchema,
  validateRetro,
  type RetroDocument,
  type RetroOutput,
} from "./retro-schemas.js";
import { measured } from "./success.js";
import { goalOf, looksAtTasks, isTaskKind, type RetroSubject } from "./task-kinds.js";

/** What a retro uses of the machine. */
export type RetroHost = Pick<
  EvalContext,
  "paths" | "store" | "agents" | "agentSettings" | "quota" | "createScratchFolder" | "now" | "log"
> & { readonly signal?: AbortSignal };

export type RetroRequest = {
  /** The kind of job or task, or the goal, to look back on. */
  readonly topic: RetroSubject;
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

function subjectKind(topic: RetroSubject): EvalRecord["subject"]["kind"] {
  if (goalOf(topic) !== null) return "goal";
  return isTaskKind(topic) ? "task-kind" : "job-kind";
}

/**
 * Runs one retro of a kind of job or task, or of a goal, and stores what it found; a usage limit waits and runs
 * it again.
 */
export async function runRetro(host: RetroHost, request: RetroRequest): Promise<RetroResult> {
  const { topic, records, before } = request;
  const look = lookBack(topic, { paths: host.paths, records, before, now: host.now() });
  const settings = host.agentSettings();
  const choice = {
    ...settings.jobs.retro,
    ...(request.model === null ? {} : { model: request.model }),
  };
  const retroId = newThreadId(host.now(), "retro");
  const pieces = looksAtTasks(topic) ? "tasks" : "runs";
  const extent = `${look.names.size} ${pieces}, ${look.read.length} of them in full`;
  const label = `retro ${topic}`;
  const sourceFolders =
    request.sourceFolder === null
      ? ["workflow", "parity"].map((part) => join(host.paths.harnessRoot, part, "src"))
      : [request.sourceFolder];
  const rows = new Map([...look.names.keys()].map((name, index) => [name, look.rows[index]!]));
  const seen = createHash("sha256").update(jsonLines(look.rows)).digest("hex");
  for (;;) {
    const { recordId, attempt } = await nextRecordId(host.store, "retro", `${retroId}/retro`, 0);
    const scratch = host.createScratchFolder("workflow-retro-");
    const folder = join(scratch.path, "context");
    let started = host.now();
    let result: AgentResult<RetroOutput> | NotStarted;
    const model = choice.model ?? "default model";
    host.log(`${label}: ${extent}, on ${model}.`);
    try {
      result = await host.agents(settings).run<RetroOutput>({
        kind: "retro",
        label,
        choice,
        images: [],
        prompt: retroPrompt(topic, folder, sourceFolders),
        schema: RetroOutputSchema,
        validate: (output) => validateRetro(output, topic, rows),
        workspace: { folder, readOnly: sourceFolders },
        logFile: join(retroFolder(host.paths, retroId), "logs", `retro-${attempt}.jsonl`),
        mayStart: () => {
          writeLookBack(look, topic, folder);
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
      subject: { kind: subjectKind(topic), id: topic },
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
        schemaVersion: 4,
        retroId,
        topic,
        trial:
          look.isUnended === true ||
          [request.model, request.before, request.sourceFolder].some((own) => own !== null),
        endedUtc: host.now().toISOString(),
        record: recordId,
        lastUtc: look.lastUtc,
        open: [...look.open],
        runs: Object.fromEntries(look.names),
        read: [...look.read],
        answer: {
          ...result.output,
          findings: result.output.findings.map((finding) => ({
            ...finding,
            success: measured(finding.success, look.rows),
          })),
        },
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

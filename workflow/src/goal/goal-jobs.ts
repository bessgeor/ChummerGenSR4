import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { z } from "zod";
import type { AgentRunners } from "../agents/agent-runners.js";
import type { JobKind } from "../agents/agent-job.js";
import { nextRecordId } from "../evals/eval-record.js";
import type { Worktrees } from "../git/worktrees.js";
import type { ScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { goalName } from "../options/goal-name.js";
import type { RunOptions } from "../options/run-options.js";
import { runRecordedJob } from "../repair/repair-job.js";
import { WorktreeGuard } from "../repair/workspace.js";
import { sha256Text } from "../steps/fingerprint.js";
import { goalPromptVersion, type GoalJobPaths } from "./goal-prompts.js";

/** The jobs that run in a worktree of their own: those of a goal and those that repair the workflow. */
export type GoalJobKind = Extract<JobKind, `goal-${string}` | `self-${string}`>;

export type GoalJobDependencies = {
  readonly agents: AgentRunners;
  readonly worktrees: Worktrees;
  readonly createScratchFolder: (prefix: string) => ScratchFolder;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

export type GoalJobRequest<T> = {
  readonly kind: GoalJobKind;
  readonly threadId: string;
  readonly options: Pick<RunOptions, "agents" | "goal">;
  /** The step the job works on, or the audit's name; part of the record's ID. */
  readonly subject: string;
  /** What the subject is and the version of the prompt: a goal's unless given. */
  readonly work?: { readonly kind: "self-repair"; readonly promptVersion: string };
  /** The version of the goal's prompt, when it is not that of its steps. */
  readonly promptVersion?: string;
  readonly logFolder: string;
  /** The commit whose source the job sees, on a branch for a job that changes it. */
  readonly source: { readonly commit: string; readonly branch: string | null };
  /** The files of the context folder, by name. */
  readonly context: Readonly<Record<string, string>>;
  readonly readable?: readonly string[];
  /** Files put into the worktree before the job starts, by path, besides those of the commit. */
  readonly files?: Readonly<Record<string, string>>;
  /** Whether the job may search the web and read pages. */
  readonly web?: boolean;
  readonly prompt: (paths: GoalJobPaths) => string;
  /** Called with the ID of the job's record before the job starts. */
  readonly keep?: (recordId: string) => void;
  readonly schema: z.ZodType<T>;
  readonly validate: (output: T) => readonly string[];
  /**
   * For a job that changes the source: takes what it left in the worktree, whether or not it
   * answered.
   */
  readonly collect?: (folder: string, output: T | null) => void;
  readonly signal?: AbortSignal;
};

export type GoalJobResult<T> = {
  readonly recordId: string;
  readonly chargedMs: number;
} & (
  | { readonly status: "answered"; readonly output: T }
  | { readonly status: "failed"; readonly reason: string }
  | { readonly status: "quota"; readonly provider: string; readonly reason: string }
);

const scratchPrefix = "workflow-goal-";

/** Whether a folder is the source folder of a goal's job. */
const isJobSource = (folder: string) =>
  basename(folder) === "source" && basename(dirname(folder)).startsWith(scratchPrefix);

/** The files of a context folder that are not as they were given. */
function changedContext(folder: string, files: Readonly<Record<string, string>>): string[] {
  const names = new Set([...Object.keys(files), ...readdirSync(folder)]);
  return [...names].filter((name) => {
    const path = join(folder, name);
    return (
      files[name] === undefined || !existsSync(path) || readFileSync(path, "utf8") !== files[name]
    );
  });
}

/**
 * Runs one job of a goal in a worktree of its own outside the repository, and stores its record.
 * Only the developer's worktree may change; a job that changed anything else ends the run as a
 * setup error, as in a repair.
 */
export async function runGoalJob<T>(
  dependencies: GoalJobDependencies,
  store: BaseStore,
  request: GoalJobRequest<T>,
): Promise<GoalJobResult<T>> {
  const { worktrees, now, log } = dependencies;
  const { kind, threadId, options, subject, source } = request;
  const choice = options.agents.jobs[kind];
  if (choice === undefined)
    throw new SetupError(
      `${kind}: the thread was started without settings for it; start a new thread.`,
    );
  const { recordId } = await nextRecordId(
    store,
    kind,
    `${threadId}/${subject}/${kind.replace(/^\w+-/, "")}`,
    0,
  );
  const label = `${kind.replace("-", " ")} ${subject}`;
  const scratch = dependencies.createScratchFolder(scratchPrefix);
  const paths: GoalJobPaths = {
    source: join(scratch.path, "source"),
    context: join(scratch.path, "context"),
  };
  const writable = source.branch !== null;
  let failing = true;
  try {
    mkdirSync(paths.context);
    for (const [name, text] of Object.entries(request.context))
      writeFileSync(join(paths.context, name), text);
    if (source.branch === null) worktrees.addDetached(paths.source, source.commit);
    else {
      worktrees.removeLeft(source.branch, isJobSource);
      worktrees.add(paths.source, source.branch, source.commit);
    }
    for (const [path, text] of Object.entries(request.files ?? {})) {
      mkdirSync(dirname(join(paths.source, path)), { recursive: true });
      writeFileSync(join(paths.source, path), text);
    }
    const guard = new WorktreeGuard(worktrees);
    guard.record(paths.source);
    const prompt = request.prompt(paths);
    request.keep?.(recordId);
    log(
      `${label}: running on ${choice.provider} (${choice.model ?? "default model"}, effort ` +
        `${choice.effort}).`,
    );
    const readable = request.readable ?? [];
    const ran = await runRecordedJob<T>(
      {
        runner: dependencies.agents(options.agents),
        store,
        threadId,
        clusterId: subject,
        contextHash: sha256Text(prompt),
        // The harness's work on itself runs with a thread's options, but not for its goal.
        ...(request.work === undefined ? { goal: goalName(options) } : {}),
        choice,
        now,
        budgetSpent: () => false,
        charge: () => undefined,
        ...(request.signal === undefined ? {} : { signal: request.signal }),
      },
      {
        kind,
        subject: { kind: request.work?.kind ?? "goal-step", id: subject },
        label,
        recordId,
        promptVersion:
          request.work?.promptVersion ?? request.promptVersion ?? goalPromptVersion,
        prompt,
        images: [],
        ...(request.web === true ? { web: true } : {}),
        schema: request.schema,
        validate: request.validate,
        workspace: writable
          ? { folder: paths.source, readOnly: [paths.context, ...readable], writable: true }
          : { folder: paths.context, readOnly: [paths.source, ...readable] },
        timeoutMinutes: () => choice.timeoutMinutes,
        logFile: join(
          request.logFolder,
          `${recordId.slice(threadId.length + 1).replaceAll("/", "-")}.jsonl`,
        ),
        stage: () => undefined,
        outside: async () => [
          ...guard.changes(paths.source),
          ...changedContext(paths.context, request.context).map(
            (name) => `the context file ${name} changed`,
          ),
          ...(writable
            ? []
            : worktrees
                .stagedNames(paths.source, source.commit)
                .map((path) => `the source file ${path} changed`)),
        ],
      },
    );
    if (ran === null) throw new Error(`${label} did not start although nothing holds it back.`);
    const { result, record } = ran;
    failing = false;
    // Also what a job left that a usage limit stopped: the next round goes on from it.
    request.collect?.(paths.source, result.ok ? result.output : null);
    if (!result.ok && result.failure.kind === "quota_exhausted") {
      return {
        recordId,
        chargedMs: 0,
        status: "quota",
        provider: choice.provider,
        reason: result.failure.message,
      };
    }
    const chargedMs = record.durationMs;
    if (result.ok) return { recordId, chargedMs, status: "answered", output: result.output };
    log(`${label}: ${result.failure.kind}: ${result.failure.message}`);
    return {
      recordId,
      chargedMs,
      status: "failed",
      reason: `${result.failure.kind}: ${result.failure.message}`,
    };
  } finally {
    release(dependencies, paths.source, scratch, label, failing);
  }
}

/**
 * Removes a job's worktree and scratch folder; a leftover fails the run unless something else
 * already does.
 */
function release(
  { worktrees, log }: GoalJobDependencies,
  source: string,
  scratch: ScratchFolder,
  label: string,
  failing: boolean,
): void {
  try {
    worktrees.remove(source);
  } catch (error) {
    if (!failing) throw error;
    log(`${label}: the worktree ${source} could not be removed (${(error as Error).message}).`);
  }
  try {
    scratch.remove();
  } catch (error) {
    log(
      `${label}: ${scratch.path} could not be removed (${(error as Error).message}); remove ` +
        "it by hand.",
    );
  }
}

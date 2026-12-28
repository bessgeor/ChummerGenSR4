import type { z } from "zod";

/**
 * `review`: a review of a repair job's change before its build, which a revision of the change answers. The `goal-` jobs work
 * toward a goal of the source code: the plan of its next task, the challenge of the plan, the change, the change's review, and
 * the audit of a goal the compiled code meets; before that `goal-inspect`, `goal-define`, `goal-research` and `goal-decide`
 * write down what the goal wants and how. The `self-` jobs repair the workflow's own code after it stopped the loop. `retro` looks
 * back on the runs of another job kind.
 */
export const jobKinds = [
  "hypothesis", "challenge", "grade", "repair", "rank", "scenario", "tune", "review",
  "goal-inspect", "goal-define", "goal-research", "goal-decide", "goal-plan", "goal-challenge", "goal-dev", "goal-review", "goal-audit",
  "self-plan", "self-dev", "self-review", "retro",
] as const;
export type JobKind = (typeof jobKinds)[number];

/** `claude` runs the Claude Code CLI under the subscription; `claude-api` calls the Claude API with an API key. */
export const providers = ["claude", "codex", "claude-api"] as const;
export type Provider = (typeof providers)[number];

export const efforts = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof efforts)[number];

/** Which provider, model and effort run a job kind, and how long one job may take. */
export type AgentChoice = {
  readonly provider: Provider;
  /** The model name, or null for the provider's default model. */
  readonly model: string | null;
  readonly effort: Effort;
  readonly timeoutMinutes: number;
};

/** One model job: a prompt, images and an output schema, run in its own folder, read-only unless the workspace is writable. */
export type AgentJob<T> = {
  readonly kind: JobKind;
  /** Prefix of the job's progress lines, for example `hypothesis d-1234`. */
  readonly label: string;
  readonly prompt: string;
  /** Absolute paths of images the model is shown; they lie in the job folder. */
  readonly images: readonly string[];
  readonly schema: z.ZodType<T>;
  /** Checks a schema-valid output against what the job was given; each returned line is an error. */
  readonly validate: (output: T) => readonly string[];
  /**
   * The job's working folder and other folders it may read. A writable job may change files in its working folder
   * only; every other job may change nothing.
   */
  readonly workspace: { readonly folder: string; readonly readOnly: readonly string[]; readonly writable?: boolean };
  /** Whether the job may also search the web and read pages; none does unless it says so. */
  readonly web?: boolean;
  readonly choice: AgentChoice;
  /** Where the adapter writes the provider's raw event stream. */
  readonly logFile: string;
  /** Aborts when the run stops: the job is stopped and the adapter throws a setup error. */
  readonly signal?: AbortSignal;
  /**
   * Asked while the job waits for memory with its place in the model pool; true ends the wait, so a job that `mayStart`
   * will refuse (its budget or deadline is gone) does not wait out a memory shortage first.
   */
  readonly giveUpWaiting?: () => boolean;
  /** Asked when the job gets its place in the model pool; `false` means the job is not started. */
  readonly mayStart?: () => boolean;
  /** Called with the job's result while the job still holds its place in the model pool, before a queued job asks `mayStart`. */
  readonly onResult?: (result: AgentResult<T>) => void;
};

export type AgentUsage = {
  readonly inputTokens: number;
  readonly cachedInputTokens: number;
  /** The part of the input written to the cache, which costs more than other input; absent when the provider does not say. */
  readonly cacheWriteTokens?: number;
  readonly outputTokens: number;
  /** The cost the provider reports, or null when it reports none. */
  readonly costUsd: number | null;
};

/** `timeout`: the job ran past its time limit and was stopped. */
export const failureKinds = ["invalid_output", "refused", "quota_exhausted", "timeout", "infra"] as const;
export type AgentFailureKind = (typeof failureKinds)[number];

export type AgentFailure = {
  readonly kind: AgentFailureKind;
  readonly message: string;
  /** Running the job again on another backend would not help or would be unsafe: a request the API rejects as invalid, or a job that already changed files. */
  readonly noFallback?: true;
};

type Common = {
  readonly usage: AgentUsage | null;
  readonly durationMs: number;
  /** The provider's session or thread ID, when it reported one. */
  readonly sessionId: string | null;
};

export type AgentResult<T> =
  | (Common & { readonly ok: true; readonly output: T })
  | (Common & { readonly ok: false; readonly failure: AgentFailure });

/** What a runner returns for a job whose `mayStart` said no. */
export type NotStarted = { readonly started: false };
export const notStarted: NotStarted = { started: false };

export function wasNotStarted<T>(result: AgentResult<T> | NotStarted): result is NotStarted {
  return "started" in result;
}

/** Runs model jobs. A job that ran returns a result, also when it failed; a stopped run throws a setup error. */
export interface AgentRunner {
  run<T>(job: AgentJob<T>): Promise<AgentResult<T> | NotStarted>;
}

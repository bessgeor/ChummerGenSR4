// The costs and retros the page shows, shared by the server and the React client: types only.
import type { CostReport } from "../retro/cost-report.js";

/** When a kind of job or task looks back. */
export type NextRetroView = {
  readonly topic: string;
  /** The harness's own runs, or tasks, of it, from the first on. */
  readonly all: number;
  /** Those that count toward its retros: ended, and runs of the present prompt and model. */
  readonly counted: number;
  /** At how many counted ones its next retro is due. */
  readonly nextAt: number;
};

export type FindingView = {
  readonly title: string;
  readonly problem: string;
  readonly extent: string;
  readonly exit: string;
  readonly proposal: string;
  /** The eval records or tasks that show it, with what went wrong in each. */
  readonly runs: readonly { readonly record: string; readonly why: string }[];
};

export type RetroView = {
  readonly retroId: string;
  /** The kind of job or task. */
  readonly topic: string;
  /** Whether it was a trial, which later retros ignore. */
  readonly trial: boolean;
  readonly endedUtc: string;
  /** How many runs or tasks it looked back on. */
  readonly runs: number;
  readonly reason: string;
  readonly findings: readonly FindingView[];
  /** What became of its tooling debt; null while nothing was published of it. */
  readonly debt: { readonly outcome: string; readonly pullRequest: string | null } | null;
};

export type LearningView = {
  readonly costs: CostReport;
  /** The job kinds that ran at least once. */
  readonly jobs: readonly NextRetroView[];
  /** The kinds of task of which there is at least one. */
  readonly tasks: readonly NextRetroView[];
  /** The latest retros, the newest first. */
  readonly retros: readonly RetroView[];
};

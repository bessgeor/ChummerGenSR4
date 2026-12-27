// The costs and retros the page shows, shared by the server and the React client: types only.
import type { CostReport } from "../retro/cost-report.js";

/** When a job kind looks back on its runs. */
export type JobView = {
  readonly jobKind: string;
  /** The harness's own runs of it, from the first on. */
  readonly runs: number;
  /** Those that count toward its retros: ended, and of its present prompt and model. */
  readonly counted: number;
  /** At how many counted runs its next retro is due. */
  readonly nextAt: number;
};

export type FindingView = {
  readonly title: string;
  readonly problem: string;
  readonly extent: string;
  readonly exit: string;
  readonly proposal: string;
  /** The eval records that show it, with what went wrong in each. */
  readonly runs: readonly { readonly record: string; readonly why: string }[];
};

export type RetroView = {
  readonly retroId: string;
  readonly jobKind: string;
  /** Whether it was a trial, which later retros ignore. */
  readonly trial: boolean;
  readonly endedUtc: string;
  /** How many runs it looked back on. */
  readonly runs: number;
  readonly reason: string;
  readonly findings: readonly FindingView[];
};

export type LearningView = {
  readonly costs: CostReport;
  /** The job kinds that ran at least once. */
  readonly jobs: readonly JobView[];
  /** The latest retros, the newest first. */
  readonly retros: readonly RetroView[];
};

import type { EvalRecord } from "../evals/eval-record.js";
import { jobsAfter } from "./downstream.js";
import { jobCost } from "./job-cost.js";

/** What became of the harness's work on its own code that a run belongs to. */
export type WorkOutcome = { readonly outcome: string; readonly reason: string | null };

/** A job that worked with the answer of a run. */
type JobAfter = {
  readonly job: string;
  readonly status: string;
  readonly answer: Readonly<Record<string, unknown>>;
};

/** One run as a retro sees it at a glance. */
export type RunRow = {
  readonly run: string;
  readonly subject: string;
  readonly finishedUtc: string;
  readonly status: string;
  readonly message: string | null;
  readonly minutes: number;
  readonly costUsd: number | null;
  readonly outputTokens: number | null;
  /** The short fields of its answer, such as a verdict. */
  readonly answer: Readonly<Record<string, unknown>>;
  /** What a check, a proof or a person said of it. */
  readonly labels: Readonly<Record<string, unknown>>;
  /** The jobs that worked with its answer, and what they answered. */
  readonly after: readonly JobAfter[];
  readonly work: WorkOutcome | null;
  readonly wentWrong: boolean;
};

const longest = 300;
const cut = (text: string): string =>
  text.length <= longest ? text : `${text.slice(0, longest)} [cut]`;

/** The fields of an answer that say something at a glance; lists are given by their length. */
function shortAnswer(output: unknown): Record<string, unknown> {
  if (typeof output !== "object" || output === null) return {};
  return Object.fromEntries(
    Object.entries(output).flatMap(([name, value]) => {
      if (Array.isArray(value)) return [[name, `${value.length} items`]];
      if (typeof value === "string") return [[name, cut(value)]];
      return typeof value === "object" ? [] : [[name, value]];
    }),
  );
}

const failedDiscoveries: readonly string[] = [
  "not-proven",
  "invalid-plan",
  "failed-plan",
  "execution-failed",
];
/** The outcomes of work on the harness that came to nothing. */
export const failedWork: readonly string[] = ["gave_up", "not_merged", "out_of_reach"];

/** Whether a run failed, or what it answered was turned down later. */
function wentWrong({ result, labels }: EvalRecord, work: WorkOutcome | null): boolean {
  return (
    result.status !== "succeeded" ||
    labels.check === "refuted" ||
    labels.hindsight?.grade === "wrong" ||
    labels.review?.verdict === "wrong" ||
    [labels.repair, labels.widening, labels.goal].some((label) => label?.outcome === "rejected") ||
    failedDiscoveries.includes(labels.discovery?.outcome ?? "") ||
    failedWork.includes(work?.outcome ?? "")
  );
}

/** The rows of the runs, named r1, r2 and so on from the oldest. */
export function runRows(
  runs: readonly EvalRecord[],
  records: readonly EvalRecord[],
  workOf: (record: EvalRecord) => WorkOutcome | null,
): RunRow[] {
  return runs.map((run, index) => {
    const work = workOf(run);
    return {
      run: `r${index + 1}`,
      subject: run.subject.id,
      finishedUtc: run.finishedUtc,
      status: run.result.status,
      message: run.result.message === null ? null : cut(run.result.message),
      minutes: Math.round(run.durationMs / 6000) / 10,
      costUsd: jobCost(run).usd,
      outputTokens: run.usage?.outputTokens ?? null,
      answer: shortAnswer(run.output),
      labels: Object.fromEntries(Object.entries(run.labels).filter(([, label]) => label !== null)),
      after: jobsAfter(run, records).map((record) => ({
        job: record.jobKind,
        status: record.result.status,
        answer: shortAnswer(record.output),
      })),
      work:
        work === null
          ? null
          : { ...work, reason: work.reason === null ? null : cut(work.reason) },
      wentWrong: wentWrong(run, work),
    };
  });
}

/** How often each value is there. */
export function tally(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/** The numbers over all rows, so that the model counts nothing itself. */
export function rowTotals(rows: readonly RunRow[]) {
  const costs = rows.flatMap((row) => (row.costUsd === null ? [] : [row.costUsd]));
  return {
    runs: rows.length,
    wentWrong: rows.filter((row) => row.wentWrong).length,
    minutes: Math.round(rows.reduce((sum, row) => sum + row.minutes, 0)),
    costUsd: Math.round(costs.reduce((sum, cost) => sum + cost, 0) * 100) / 100,
    costUnknown: rows.length - costs.length,
    status: tally(rows.map((row) => row.status)),
    outcome: tally(
      rows.map((row) => String(row.answer["outcome"] ?? row.answer["verdict"] ?? "none")),
    ),
    work: tally(rows.map((row) => row.work?.outcome ?? "none")),
    after: tally(rows.flatMap((row) => row.after.map((next) => `${next.job} ${next.status}`))),
  };
}

/** The rows to read in full: up to half that went wrong, then any, the costliest first in both. */
export function rowsToRead<T extends Pick<RunRow, "costUsd" | "wentWrong">>(
  rows: readonly T[],
  most: number,
): T[] {
  const costliest = [...rows].sort((left, right) => (right.costUsd ?? 0) - (left.costUsd ?? 0));
  const wrong = costliest.filter((row) => row.wentWrong).slice(0, Math.ceil(most / 2));
  const others = costliest.filter((row) => !wrong.includes(row));
  return [...wrong, ...others].slice(0, most);
}

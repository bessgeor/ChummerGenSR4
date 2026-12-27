import type { EvalRecord } from "../evals/eval-record.js";
import { failedWork, runRows, tally, type RunRow, type WorkOutcome } from "./run-table.js";
import type { Task } from "./tasks.js";

/** One job of a task at a glance. */
export type JobRow = Pick<
  RunRow,
  "status" | "message" | "minutes" | "costUsd" | "answer" | "labels" | "wentWrong"
> & {
  /** Its place in the task: j1, j2 and so on. */
  readonly name: string;
  readonly job: string;
  readonly startedUtc: string;
};

/** One task as a retro sees it at a glance. */
export type TaskRow = {
  readonly task: string;
  readonly id: string;
  readonly startedUtc: string;
  readonly finishedUtc: string;
  readonly jobs: readonly JobRow[];
  /** How many of its jobs are left out, as they are about subjects that tuning is tested on. */
  readonly notShown: number;
  /** The sums over the shown jobs; the cost is null when none is known. */
  readonly minutes: number;
  readonly costUsd: number | null;
  readonly work: WorkOutcome | null;
  readonly wentWrong: boolean;
};

const rounded = (value: number, digits: number): number => Number(value.toFixed(digits));
const sum = (values: readonly number[]): number => values.reduce((total, one) => total + one, 0);
const known = (values: readonly (number | null)[]) => values.filter((value) => value !== null);

/** The rows of the tasks, named t1, t2 and so on from the oldest; every task has a shown job. */
export function taskRows(
  tasks: readonly Task[],
  maySee: (record: EvalRecord) => boolean,
  workOf: (record: EvalRecord) => WorkOutcome | null,
): TaskRow[] {
  return tasks.map((task, index) => {
    const shown = task.jobs.filter(maySee);
    const jobs = runRows(shown, [], () => null).map(
      (row, at): JobRow => ({
        name: `j${at + 1}`,
        job: shown[at]!.jobKind,
        startedUtc: shown[at]!.startedUtc,
        status: row.status,
        message: row.message,
        minutes: row.minutes,
        costUsd: row.costUsd,
        answer: row.answer,
        labels: row.labels,
        wentWrong: row.wentWrong,
      }),
    );
    const costs = known(jobs.map((job) => job.costUsd));
    const work = workOf(shown[0]!);
    return {
      task: `t${index + 1}`,
      id: task.id,
      startedUtc: task.jobs[0]!.startedUtc,
      finishedUtc: task.finishedUtc,
      jobs,
      notShown: task.jobs.length - shown.length,
      minutes: rounded(sum(jobs.map((job) => job.minutes)), 1),
      costUsd: costs.length === 0 ? null : rounded(sum(costs), 4),
      work,
      wentWrong: jobs.some((job) => job.wentWrong) || failedWork.includes(work?.outcome ?? ""),
    };
  });
}

/** The numbers over all rows, so that the model counts nothing itself. */
export function taskTotals(rows: readonly TaskRow[]) {
  const jobs = rows.flatMap((row) => row.jobs);
  const costs = known(jobs.map((job) => job.costUsd));
  return {
    tasks: rows.length,
    wentWrong: rows.filter((row) => row.wentWrong).length,
    jobs: jobs.length,
    jobsNotShown: sum(rows.map((row) => row.notShown)),
    minutes: Math.round(sum(jobs.map((job) => job.minutes))),
    costUsd: rounded(sum(costs), 2),
    costUnknown: jobs.length - costs.length,
    status: tally(jobs.map((job) => `${job.job} ${job.status}`)),
    jobsPerTask: tally(rows.map((row) => `${row.jobs.length} jobs`)),
    work: tally(rows.map((row) => row.work?.outcome ?? "none")),
  };
}

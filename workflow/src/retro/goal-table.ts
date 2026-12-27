import type { EvalRecord, GoalLabel } from "../evals/eval-record.js";
import type { RunEnds } from "./run-ends.js";
import { tally, type WorkOutcome } from "./run-table.js";
import type { TaskKind } from "./task-kinds.js";
import { taskRows } from "./task-table.js";
import { taskCounts, type Task } from "./tasks.js";

export type GoalTask = {
  readonly kind: TaskKind;
  readonly task: Task;
  readonly hasEnded: boolean;
};

/** The tasks of the given jobs, the oldest first, also those that have not ended. */
export function goalTasks(records: readonly EvalRecord[], ends: RunEnds, now: Date): GoalTask[] {
  return taskCounts(records, ends, now)
    .flatMap(({ topic, open, counted }) =>
      [...open, ...counted].map((task) => ({
        kind: topic,
        task,
        hasEnded: counted.includes(task),
      })),
    )
    .sort((left, right) => left.task.finishedUtc.localeCompare(right.task.finishedUtc));
}

/** One task on the way to a goal, without its jobs' answers, since a goal has hundreds of tasks. */
export type GoalRow = {
  readonly task: string;
  readonly kind: TaskKind;
  readonly id: string;
  readonly startedUtc: string;
  readonly finishedUtc: string;
  /** Its shown jobs, by kind. */
  readonly jobs: Readonly<Record<string, number>>;
  readonly notShown: number;
  readonly minutes: number;
  readonly costUsd: number | null;
  /** What became of a step toward the goal; `left` is what the measure still found. */
  readonly step: {
    readonly outcome: GoalLabel["outcome"];
    readonly stage: GoalLabel["stage"];
    readonly reason: string | null;
    readonly leftBefore: number;
    readonly leftAfter: number | null;
  } | null;
  readonly work: WorkOutcome | null;
  readonly wentWrong: boolean;
};

const longest = 200;
const cut = (text: string): string =>
  text.length <= longest ? text : `${text.slice(0, longest)} [cut]`;

function stepOf({ jobs }: Task): GoalRow["step"] {
  const label = jobs.filter((job) => job.labels.goal !== null).at(-1)?.labels.goal;
  if (label == null) return null;
  const { outcome, stage, reason, leftBefore, leftAfter } = label;
  return { outcome, stage, reason: reason === null ? null : cut(reason), leftBefore, leftAfter };
}

/** The rows of the tasks, named t1, t2 and so on from the oldest; every task has a shown job. */
export function goalRows(
  tasks: readonly GoalTask[],
  maySee: (record: EvalRecord) => boolean,
  workOf: (record: EvalRecord) => WorkOutcome | null,
): GoalRow[] {
  const rows = taskRows(tasks.map(({ task }) => task), maySee, workOf);
  return rows.map(({ jobs, ...row }, index) => ({
    ...row,
    kind: tasks[index]!.kind,
    jobs: tally(jobs.map((job) => job.job)),
    step: stepOf(tasks[index]!.task),
  }));
}

const sum = (values: readonly number[]): number => values.reduce((total, one) => total + one, 0);

function numbers(rows: readonly GoalRow[]) {
  const costs = rows.flatMap((row) => (row.costUsd === null ? [] : [row.costUsd]));
  return {
    tasks: rows.length,
    wentWrong: rows.filter((row) => row.wentWrong).length,
    minutes: Math.round(sum(rows.map((row) => row.minutes))),
    costUsd: Number(sum(costs).toFixed(2)),
    costUnknown: rows.length - costs.length,
  };
}

/** The numbers over the whole way, so that the model counts nothing itself. */
export function goalTotals(rows: readonly GoalRow[]) {
  const steps = rows.flatMap(({ task, finishedUtc, step }) =>
    step === null ? [] : [{ task, finishedUtc, ...step }],
  );
  const merged = steps.filter((step) => step.outcome === "promoted");
  return {
    firstUtc: rows.map((row) => row.startedUtc).sort()[0]!,
    lastUtc: rows.at(-1)!.finishedUtc,
    ...numbers(rows),
    byKind: Object.fromEntries(
      Object.keys(tally(rows.map((row) => row.kind))).map((kind) => [
        kind,
        numbers(rows.filter((row) => row.kind === kind)),
      ]),
    ),
    steps: {
      merged: merged.length,
      rejected: tally(
        steps.filter((step) => step.outcome === "rejected").map((step) => step.stage ?? "none"),
      ),
      /** What the goal's measure still found after each merged step. */
      left: merged.map(({ task, finishedUtc, leftBefore, leftAfter }) => ({
        task,
        finishedUtc,
        leftBefore,
        leftAfter,
      })),
    },
  };
}

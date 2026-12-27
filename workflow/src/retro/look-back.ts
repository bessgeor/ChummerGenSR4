import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { JobKind } from "../agents/agent-job.js";
import { partitionOf } from "../evals/dataset.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { evaluatedJobKinds } from "../evals/evaluated-job-kinds.js";
import { goalsEndedHere } from "../goal/goals-here.js";
import { readGoals } from "../goal/met-goal.js";
import { SetupError } from "../host/setup-error.js";
import type { WorkflowPaths } from "../paths.js";
import { readAbilities } from "../self/ability-history.js";
import { readRepairs } from "../self/failure.js";
import { readTools, toolsFor, type Tool } from "../self/tool-history.js";
import {
  autoDatasetSeed,
  autoDatasetTestPercent,
  partitionKeyOf,
} from "../tuning/auto-dataset.js";
import { jobsAfter } from "./downstream.js";
import { goalRows, goalTasks, goalTotals } from "./goal-table.js";
import { newPieces, pieceId, readRetros, retrosOf } from "./retro-history.js";
import type { RetroDocument, StoredFinding } from "./retro-schemas.js";
import { runCounts, type Counts } from "./run-counts.js";
import { recordedEnds, type RunEnds } from "./run-ends.js";
import { copyRun } from "./run-files.js";
import { recordedGoals } from "./run-goals.js";
import { rowsToRead, rowTotals, runRows, type WorkOutcome } from "./run-table.js";
import { successNow, type Row, type SuccessNow } from "./success.js";
import {
  goalOf,
  isTaskKind,
  looksAtTasks,
  type RetroSubject,
  type RetroTopic,
  type TaskKind,
} from "./task-kinds.js";
import { taskRows, taskTotals } from "./task-table.js";
import { taskCounts, type Task } from "./tasks.js";

/** How many runs the table holds at most, the newest ones. */
const maximumRows = 100;
/** How many of them the job gets in full. */
const maximumRead = 8;
/** How many of the jobs after such a run it gets in full. */
const maximumAfter = 4;
/** How many tasks the table holds at most, the newest ones, and how many jobs they may have. */
const maximumTasks = 40;
const maximumTaskJobs = 300;
/** How many tasks the table of a goal holds at most, the newest ones; its numbers are over all. */
const maximumGoalTasks = 400;
/** How many of the tasks the job gets in full, and how many jobs of each. */
const maximumTasksRead = 4;
const maximumJobsRead = 12;

/** What a retro looks back on, worked out by the program. */
export type LookBack = {
  /** The rows of the table, one for each run or task. */
  readonly rows: readonly object[];
  readonly totals: object;
  /** What the rows are about, by their names in the table: an eval record or a task. */
  readonly names: ReadonlyMap<string, string>;
  /** The names of those copied in full. */
  readonly read: readonly string[];
  /** Copies those into a folder, each into one with its name. */
  readonly copy: (folder: string) => void;
  /** What earlier retros of the same kind found. */
  readonly earlier: readonly object[];
  readonly lastUtc: string;
  readonly open: readonly string[];
  /** The goal it is about and how it ended. */
  readonly goal?: object;
  /** Whether that goal is still worked on: a look at it in between counts as a trial. */
  readonly isUnended?: boolean;
};

export type LookBackRequest = {
  readonly paths: WorkflowPaths;
  readonly records: readonly EvalRecord[];
  /** Only what finished before this time, for a trial. */
  readonly before: string | null;
  readonly now: Date;
};

/**
 * Whether a retro may see a record. Tuning tests its candidates on the hidden half of the subjects
 * of the kinds it measures: what a retro learned from those would make that test worthless.
 */
export function maySee(record: EvalRecord): boolean {
  if (!(evaluatedJobKinds as readonly string[]).includes(record.jobKind)) return true;
  const key = partitionKeyOf(record);
  return partitionOf(autoDatasetSeed, key, autoDatasetTestPercent) === "development";
}

type WorkOf = (record: EvalRecord) => WorkOutcome | null;

/** What became by a time of the repairs, abilities and tools of the harness's code, by thread. */
function selfWork(paths: WorkflowPaths, before: string | null): WorkOf {
  const folder = join(paths.repositoryRoot, "out", "self");
  const outcomes = new Map<string, WorkOutcome & { readonly endedUtc: string | null }>([
    ...readRepairs(folder).map((repair) => [repair.repairId, repair] as const),
    ...readAbilities(folder).map((ability) => [ability.abilityId, ability] as const),
    ...readTools(folder).map((tool) => [tool.toolId, tool] as const),
  ]);
  return (record) => {
    const work = outcomes.get(record.threadId);
    const isKnown = before === null || (work?.endedUtc ?? before) < before;
    return work === undefined || !isKnown ? null : { outcome: work.outcome, reason: work.reason };
  };
}

/** What both kinds of retro share: the records and retros of the time asked for. */
type Past = {
  readonly paths: WorkflowPaths;
  readonly records: readonly EvalRecord[];
  readonly retros: readonly RetroDocument[];
  readonly ends: RunEnds;
  readonly workOf: WorkOf;
  readonly tools: readonly Tool[];
  /** Whether it is a trial of the past, which looks at all counted runs or tasks. */
  readonly isPast: boolean;
  readonly now: Date;
};

type Piece = EvalRecord | Task;

const runsIn = ({ records, ends, now }: Past, jobKind: JobKind) =>
  runCounts(records, ends, now).find((found) => found.topic === jobKind)!;
const tasksIn = ({ records, ends, now }: Past, kind: TaskKind) =>
  taskCounts(records, ends, now).find((found) => found.topic === kind)!;

const startOf = (piece: Piece): string =>
  "jobs" in piece ? piece.jobs[0]!.startedUtc : piece.startedUtc;

/** The rows of what counts since a retro and started after a time, the oldest first. */
function rowsSince(retro: RetroDocument, past: Past, after: string): readonly Row[] {
  const { topic } = retro;
  // A goal that ended has no later tasks, so those of the goals after it show what has changed.
  if (goalOf(topic) !== null) {
    const { paths, records, ends, workOf, now } = past;
    const goals = recordedGoals(paths);
    const later = goalTasks(records.filter((record) => goals(record) != null), ends, now).filter(
      ({ task, hasEnded }) =>
        hasEnded &&
        task.finishedUtc > retro.endedUtc &&
        startOf(task) > after &&
        task.jobs.some(maySee),
    );
    return goalRows(later, maySee, workOf);
  }
  if (isTaskKind(topic)) {
    const tasks = newPieces(tasksIn(past, topic), [retro]).filter((task) => startOf(task) > after);
    return taskRows(tasks.filter((task) => task.jobs.some(maySee)), maySee, past.workOf);
  }
  const runs = newPieces(runsIn(past, topic as JobKind), [retro])
    .filter((run) => startOf(run) > after)
    .filter(maySee);
  return runRows(runs, past.records.filter(maySee), past.workOf);
}

/** A finding with what was built for it, and where its target stands, if it has one. */
export type FindingNow = StoredFinding & {
  readonly now: SuccessNow | null;
  readonly tools: readonly Tool[];
};

function findingsNow(retro: RetroDocument, past: Past): FindingNow[] {
  const known = new Map<string, readonly Row[]>();
  const rowsAfter = (time: string) => {
    const rows = known.get(time) ?? rowsSince(retro, past, time);
    known.set(time, rows);
    return rows;
  };
  return retro.answer.findings.map((finding) => {
    const tools = toolsFor(past.tools, retro.retroId, finding.title);
    // What ran before the last tool was merged says nothing about it.
    const merged = tools.filter((tool) => tool.outcome === "merged").at(-1)?.endedUtc ?? "";
    const { success } = finding;
    const now = success === null ? null : successNow(success, rowsAfter(merged));
    return { ...finding, now, tools };
  });
}

/** The runs or tasks to look back on, and what the next retro needs to go on from here. */
function piecesOf<T extends Piece>(counts: Counts<RetroTopic, T>, past: Past) {
  const { retros, isPast } = past;
  const isNew = isPast ? [...counts.counted] : newPieces(counts, retros);
  return {
    isNew,
    rest: {
      earlier: retrosOf(retros, counts.topic).map((retro) => ({
        endedUtc: retro.endedUtc,
        ...retro.answer,
        findings: findingsNow(retro, past).map(({ tools, ...finding }) => ({
          ...finding,
          built: tools.map(({ title, outcome, reason }) => ({ title, outcome, reason })),
        })),
      })),
      lastUtc: isNew.at(-1)?.finishedUtc ?? "",
      open: counts.open.map(pieceId),
    },
  };
}

const nothingNew = (what: string) =>
  new SetupError(`There are no new ${what} a retro can look back on.`);

function lookAtRuns(jobKind: JobKind, past: Past): LookBack {
  const { paths, records, workOf } = past;
  const counts = runsIn(past, jobKind);
  const { isNew, rest } = piecesOf(counts, past);
  const runs = isNew.filter(maySee).slice(-maximumRows);
  if (runs.length === 0) throw nothingNew(`runs of ${jobKind} jobs`);
  const visible = records.filter(maySee);
  const rows = runRows(runs, visible, workOf);
  const runOf = new Map(rows.map((row, index) => [row.run, runs[index]!]));
  const read = rowsToRead(rows, maximumRead).map((row) => row.run);
  return {
    ...rest,
    rows,
    totals: rowTotals(rows),
    names: new Map([...runOf].map(([name, record]) => [name, record.recordId])),
    read,
    copy: (folder) => {
      for (const name of read) {
        const record = runOf.get(name)!;
        copyRun(paths, record, join(folder, name));
        jobsAfter(record, visible)
          .slice(0, maximumAfter)
          .forEach((next, index) =>
            copyRun(paths, next, join(folder, name, `after-${index + 1}-${next.jobKind}`)),
          );
      }
    },
  };
}

/** Copies a task into a folder, each of its jobs into one with its name in the task's row. */
function copyTask(paths: WorkflowPaths, task: Task, folder: string): void {
  const visible = task.jobs.filter(maySee);
  const { jobs } = taskRows([task], maySee, () => null)[0]!;
  for (const job of rowsToRead(jobs, maximumJobsRead)) {
    const record = visible[jobs.indexOf(job)]!;
    copyRun(paths, record, join(folder, `${job.name}-${record.jobKind}`));
  }
}

/** The newest tasks that fit in the table, the oldest first; at least one. */
function newestTasks(tasks: readonly Task[]): Task[] {
  let jobs = 0;
  const fitting = [...tasks].reverse().filter((task, index) => {
    jobs += task.jobs.length;
    return index === 0 || (index < maximumTasks && jobs <= maximumTaskJobs);
  });
  return fitting.reverse();
}

function lookAtTasks(kind: TaskKind, past: Past): LookBack {
  const { paths, workOf } = past;
  const counts = tasksIn(past, kind);
  const { isNew, rest } = piecesOf(counts, past);
  const tasks = newestTasks(isNew.filter((task) => task.jobs.some(maySee)));
  if (tasks.length === 0) throw nothingNew(`tasks of the kind ${kind}`);
  const rows = taskRows(tasks, maySee, workOf);
  const taskOf = new Map(rows.map((row, index) => [row.task, tasks[index]!]));
  const read = rowsToRead(rows, maximumTasksRead).map((row) => row.task);
  return {
    ...rest,
    rows,
    totals: taskTotals(rows),
    names: new Map([...taskOf].map(([name, task]) => [name, task.id])),
    read,
    copy: (folder) => {
      for (const name of read) copyTask(paths, taskOf.get(name)!, join(folder, name));
    },
  };
}

/** The whole way to a goal: every task that worked for it, from the first on. */
function lookAtGoal(name: string, past: Past): LookBack {
  const { paths, records, retros, ends, workOf, now } = past;
  const goal = readGoals(paths.repositoryRoot).get(name);
  if (goal === undefined) throw new SetupError(`There is no goal '${name}'.`);
  const end = past.isPast
    ? undefined
    : goalsEndedHere(paths).find((ended) => ended.goal.name === name);
  const goals = recordedGoals(paths);
  const own = records.filter((record) => goals(record) === name);
  const tasks = goalTasks(own, ends, now).filter(({ task }) => task.jobs.some(maySee));
  if (tasks.length === 0) throw nothingNew(`tasks for the goal ${name}`);
  const rows = goalRows(tasks, maySee, workOf);
  const shown = rows.slice(-maximumGoalTasks);
  const taskNamed = new Map(rows.map((row, index) => [row.task, tasks[index]!.task]));
  const read = rowsToRead(shown, maximumTasksRead).map((row) => row.task);
  const topicsOfGoals = retros.filter((retro) => goalOf(retro.topic) !== null && !retro.trial);
  return {
    rows: shown,
    totals: goalTotals(rows),
    names: new Map(shown.map((row) => [row.task, row.id])),
    read,
    copy: (folder) => read.forEach((row) => copyTask(paths, taskNamed.get(row)!, join(folder, row))),
    earlier: topicsOfGoals.map((retro) => ({
      topic: retro.topic,
      endedUtc: retro.endedUtc,
      ...retro.answer,
      findings: findingsNow(retro, past),
    })),
    lastUtc: end?.endedUtc ?? tasks.at(-1)!.task.finishedUtc,
    open: [],
    goal: {
      ...goal,
      ended: end === undefined ? null : { outcome: end.outcome, by: end.by, utc: end.endedUtc },
    },
    isUnended: end === undefined,
  };
}

function pastOf(request: LookBackRequest): Past {
  const { paths, before, now } = request;
  const until = (utc: string) => before === null || utc < before;
  return {
    paths,
    records: request.records.filter((record) => until(record.finishedUtc)),
    retros: readRetros(paths).filter((retro) => until(retro.endedUtc)),
    // A trial of the past takes what followed until then, though the work may still go on today.
    ends: before === null ? recordedEnds(paths) : () => true,
    workOf: selfWork(paths, before),
    tools: readTools(join(paths.repositoryRoot, "out", "self")),
    isPast: before !== null,
    now,
  };
}

/** Every finding of the harness's own retros, the oldest first, with where its target stands. */
export function allFindings(
  request: Omit<LookBackRequest, "before">,
): { readonly retro: RetroDocument; readonly findings: readonly FindingNow[] }[] {
  const past = pastOf({ ...request, before: null });
  return past.retros
    .filter((retro) => !retro.trial)
    .map((retro) => ({ retro, findings: findingsNow(retro, past) }));
}

/** What a retro looks back on; a setup error when nothing is new. */
export function lookBack(topic: RetroSubject, request: LookBackRequest): LookBack {
  const past = pastOf(request);
  const goal = goalOf(topic);
  if (goal !== null) return lookAtGoal(goal, past);
  return isTaskKind(topic) ? lookAtTasks(topic, past) : lookAtRuns(topic as JobKind, past);
}

/** Writes the folder of the retro's job: the numbers, the table, and what it gets in full. */
export function writeLookBack(look: LookBack, topic: RetroSubject, folder: string): void {
  mkdirSync(folder, { recursive: true });
  const write = (name: string, value: unknown) =>
    writeFileSync(join(folder, name), `${JSON.stringify(value, null, 2)}\n`);
  write("totals.json", look.totals);
  write("earlier.json", look.earlier);
  if (look.goal !== undefined) write("goal.json", look.goal);
  const table = looksAtTasks(topic) ? "tasks" : "runs";
  writeFileSync(join(folder, `${table}.jsonl`), jsonLines(look.rows));
  look.copy(join(folder, table));
}

export const jsonLines = (rows: readonly object[]): string =>
  rows.map((row) => `${JSON.stringify(row)}\n`).join("");

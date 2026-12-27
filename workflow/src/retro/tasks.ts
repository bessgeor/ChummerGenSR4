import type { JobKind } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { cutOffDays, wasCutShort, type Counts } from "./run-counts.js";
import type { RunEnds } from "./run-ends.js";
import { taskKinds, type TaskKind } from "./task-kinds.js";

/** The kind of task a job belongs to; a job kind that is not here belongs to none. */
const taskOf: Readonly<Partial<Record<JobKind, TaskKind>>> = {
  hypothesis: "fix",
  challenge: "fix",
  repair: "fix",
  review: "fix",
  "goal-plan": "goal-step",
  "goal-challenge": "goal-step",
  "goal-dev": "goal-step",
  "goal-review": "goal-step",
  "goal-audit": "goal-step",
  rank: "discovery",
  scenario: "discovery",
  "self-plan": "harness-change",
  "self-dev": "harness-change",
  "self-review": "harness-change",
};

/** The tasks whose jobs share the subject too; the others are all a thread did of their kind. */
const bySubject: readonly TaskKind[] = ["fix", "goal-step"];

/** A piece of work with all its jobs. */
export type Task = {
  readonly id: string;
  /** Its jobs, the oldest first. */
  readonly jobs: readonly EvalRecord[];
  /** When its last job finished. */
  readonly finishedUtc: string;
};

/** What the jobs of a task share. Scenarios written ahead belong to the discovery they are for. */
function idOf(kind: TaskKind, record: EvalRecord): string {
  const thread = record.threadId.replace(/^(disc-.+)-ahead$/, "$1");
  return bySubject.includes(kind) ? `${thread}/${record.subject.id}` : thread;
}

/** The jobs of one task of a kind, the oldest first. */
export const jobsOfTask = (
  records: readonly EvalRecord[],
  kind: TaskKind,
  id: string,
): EvalRecord[] =>
  records
    .filter((record) => record.origin === "workflow" && taskOf[record.jobKind] === kind)
    .filter((record) => idOf(kind, record) === id)
    .sort((left, right) => left.startedUtc.localeCompare(right.startedUtc));

const day = 86_400_000;

function hasEnded({ jobs, finishedUtc }: Task, ends: RunEnds, now: Date): boolean {
  const said = jobs.map(ends);
  if (said.includes(false)) return false;
  return said.includes(true) || now.getTime() - Date.parse(finishedUtc) >= cutOffDays * day;
}

const later = (left: Task, right: Task): number =>
  left.finishedUtc.localeCompare(right.finishedUtc) || left.id.localeCompare(right.id);

/** Counts the tasks of each kind. A new prompt or model does not start the count again. */
export function taskCounts(
  records: readonly EvalRecord[],
  ends: RunEnds,
  now: Date,
): Counts<TaskKind, Task>[] {
  const found = new Map(taskKinds.map((kind) => [kind, new Map<string, EvalRecord[]>()]));
  const inOrder = [...records].sort((left, right) =>
    left.startedUtc.localeCompare(right.startedUtc),
  );
  for (const record of inOrder) {
    const kind = taskOf[record.jobKind];
    if (kind === undefined || record.origin !== "workflow") continue;
    const tasks = found.get(kind)!;
    const id = idOf(kind, record);
    tasks.set(id, [...(tasks.get(id) ?? []), record]);
  }
  return taskKinds.map((topic) => {
    const all = [...found.get(topic)!]
      .map(([id, jobs]): Task => {
        const finishedUtc = jobs.reduce(
          (last, job) => (job.finishedUtc > last ? job.finishedUtc : last),
          "",
        );
        return { id, jobs, finishedUtc };
      })
      .sort(later);
    const answered = all.filter((task) => !task.jobs.every(wasCutShort));
    const counted = answered.filter((task) => hasEnded(task, ends, now));
    return {
      topic,
      all: all.length,
      cutShort: all.length - answered.length,
      earlier: 0,
      open: answered.filter((task) => !counted.includes(task)),
      counted,
    };
  });
}

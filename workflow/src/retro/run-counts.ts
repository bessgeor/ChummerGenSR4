import { jobKinds, type JobKind } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";
import type { RetroNumbers } from "../harness-settings.js";
import type { RunEnds } from "./run-ends.js";

const day = 86_400_000;

/** After how many days a run whose work never recorded an end counts as ended: it was cut off. */
export const cutOffDays = 2;

/** The harness's own runs, or tasks, of one kind, sorted by whether a retro can look at them. */
export type Counts<Topic, Piece> = {
  readonly topic: Topic;
  /** All of the harness's own work, from the first on. */
  readonly all: number;
  /** Ended by a usage limit or by the machine: they say nothing about the job. */
  readonly cutShort: number;
  /** Made by an earlier prompt version or another model. */
  readonly earlier: number;
  /** Something that follows from them is still running or waits for an answer. */
  readonly open: readonly Piece[];
  /** What counts toward the next retro, the oldest first. */
  readonly counted: readonly Piece[];
};
export type RunCounts = Counts<JobKind, EvalRecord>;

/** Whether a usage limit or the machine ended a run, which then says nothing about the job. */
export const wasCutShort = ({ result }: EvalRecord): boolean =>
  result.status === "infra" || result.status === "quota_exhausted";

const oldestFirst = (left: EvalRecord, right: EvalRecord): number =>
  left.finishedUtc.localeCompare(right.finishedUtc) ||
  left.recordId.localeCompare(right.recordId);

/** The prompt of a run without what a tuning or its input added, for example `repair-plan-v2`. */
const codePrompt = (record: EvalRecord): string => record.promptVersion.split("+")[0]!;

/**
 * The index of the first run of the job as it is now. A job is young again after a new version of
 * a prompt in the code or a new model, but not after a tuning. A kind with several prompts, such
 * as a repair's plan and its tasks, may give each its own model, so each prompt is compared with
 * its own last run only.
 */
function startOfPresent(runs: readonly EvalRecord[]): number {
  const last = new Map<string, string>();
  let start = 0;
  runs.forEach((run, index) => {
    const prompt = codePrompt(run).replace(/-v\d+$/, "");
    const made = JSON.stringify([codePrompt(run), run.agent.provider, run.agent.model]);
    const before = last.get(prompt);
    if (before !== undefined && before !== made) start = index;
    last.set(prompt, made);
  });
  return start;
}

/** Counts the harness's own runs of each job kind; runs of evals and of the grader are none. */
export function runCounts(records: readonly EvalRecord[], ends: RunEnds, now: Date): RunCounts[] {
  const hasEnded = (run: EvalRecord): boolean =>
    ends(run) ?? now.getTime() - Date.parse(run.finishedUtc) >= cutOffDays * day;
  return jobKinds.map((topic) => {
    const all = records
      .filter((record) => record.jobKind === topic && record.origin === "workflow")
      .sort(oldestFirst);
    const answered = all.filter((run) => !wasCutShort(run));
    const start = startOfPresent(answered);
    const present = answered.slice(start);
    const counted = present.filter(hasEnded);
    const open = present.filter((run) => !counted.includes(run));
    return {
      topic,
      all: all.length,
      cutShort: all.length - answered.length,
      earlier: start,
      open,
      counted,
    };
  });
}

/** The count at which the next retro is due when the last one was made at `last` (0: none yet). */
export function nextRetroAt(numbers: RetroNumbers, last: number): number {
  const listed = numbers.after.find((count) => count > last);
  if (listed !== undefined) return listed;
  const end = numbers.after.at(-1)!;
  return end + (Math.floor((last - end) / numbers.thenEvery) + 1) * numbers.thenEvery;
}

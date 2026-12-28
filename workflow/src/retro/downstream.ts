import type { JobKind } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";

/**
 * The jobs that work with the answer of a job, or answer it. A new job kind does not compile
 * until this says what follows from it.
 */
export const followedBy: Readonly<Record<JobKind, readonly JobKind[]>> = {
  hypothesis: ["challenge", "repair", "review"],
  challenge: ["repair", "review"],
  grade: [],
  repair: ["repair", "review"],
  review: ["repair", "review"],
  rank: ["scenario"],
  scenario: [],
  tune: [],
  "goal-inspect": ["goal-define", "goal-plan"],
  "goal-define": ["goal-research", "goal-decide", "goal-plan"],
  "goal-research": ["goal-decide", "goal-plan"],
  "goal-decide": ["goal-plan", "goal-challenge"],
  "goal-plan": ["goal-challenge", "goal-dev", "goal-review"],
  "goal-challenge": ["goal-plan", "goal-dev", "goal-review"],
  "goal-dev": ["goal-dev", "goal-review"],
  "goal-review": ["goal-dev", "goal-review"],
  "goal-audit": ["goal-plan"],
  "self-plan": ["self-dev", "self-review"],
  "self-dev": ["self-dev", "self-review"],
  "self-review": ["self-dev", "self-review"],
  retro: [],
};

/** The kinds whose jobs hand their answer to jobs about something else in the same thread. */
const acrossSubjects: readonly JobKind[] = [
  "rank",
  "goal-audit",
  "goal-inspect",
  "goal-define",
  "goal-research",
  "goal-decide",
];

/** The later jobs that a run led to, the oldest first. */
export function jobsAfter(run: EvalRecord, records: readonly EvalRecord[]): EvalRecord[] {
  const kinds = followedBy[run.jobKind];
  return records
    .filter(
      (record) =>
        record.origin === "workflow" &&
        record.threadId === run.threadId &&
        kinds.includes(record.jobKind) &&
        (acrossSubjects.includes(run.jobKind) || record.subject.id === run.subject.id) &&
        record.startedUtc >= run.finishedUtc &&
        // A challenge names its hypothesis, since a difference may have several.
        (run.jobKind !== "hypothesis" ||
          record.challenged === null ||
          record.challenged === run.recordId),
    )
    .sort((left, right) => left.startedUtc.localeCompare(right.startedUtc));
}

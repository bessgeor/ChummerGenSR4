import { allOpen, withFinding, type FindingRules, type OpenFindings } from "./open-findings.js";
import type { ReviewOutput } from "./review.js";

/** Why the developer gets another round: which check spoke against the change, and what it said. */
export type Feedback = {
  readonly source: string;
  readonly text: string;
  /** Folders the developer may read for it. */
  readonly folders: readonly string[];
};

/** Where a change stands between two jobs. A loop keeps its own fields beside these. */
export type ChangeWork = {
  /** Rounds of the developer so far. */
  readonly rounds: number;
  readonly summary: string | null;
  /** What the developer said to the last feedback. */
  readonly reply: string | null;
  readonly feedback: Feedback | null;
  readonly reviews: readonly ReviewOutput[];
  /** Whether the developer changed something since the loop's checks last ran. */
  readonly unchecked: boolean;
  /** All that is open, in a loop that keeps more than the last finding. */
  readonly open?: OpenFindings;
};

export const newWork: ChangeWork = {
  rounds: 0,
  summary: null,
  reply: null,
  feedback: null,
  reviews: [],
  unchecked: false,
};

/** The points on which loops differ on purpose. */
export type RoundRules = {
  /** The most rounds of the developer, whatever sent it back. */
  readonly rounds: number;
  /** The most reviews that may ask for changes; 0 for a change nobody reviews. */
  readonly refusals: number;
  /** After the last of them: one more round that nobody reviews, or the end of the work. */
  readonly afterLastRefusal: "one-more-round" | "give-up";
  /** Whether a change without a review goes on, since the loop's later checks still judge it. */
  readonly failedReview: "pass" | "give-up";
  readonly failedRound: "again" | "give-up";
  /** Whether a developer who declines a revision keeps the change it had made. */
  readonly declinedRevision: "pass" | "give-up";
  /** Given by a loop that keeps findings open until their step passes; else the last one counts. */
  readonly findings?: FindingRules;
};

/** How a job ended: `held` when a limit of the loop stopped it or did not let it start. */
export type JobEnd<W, A> =
  | { readonly kind: "answered"; readonly work: W; readonly answer: A }
  | { readonly kind: "failed"; readonly work: W; readonly reason: string }
  | { readonly kind: "held" };

export type DeveloperAnswer = {
  /** False when the developer says that it cannot make the change. */
  readonly made: boolean;
  /** Whether the source differs from before the round, and from before the first one. */
  readonly moved: boolean;
  readonly changed: boolean;
  readonly reason: string;
  readonly summary: string;
};

/** Where the two jobs run: the loop's prompts, agents, worktree, records and limits. */
export type Bench<W> = {
  readonly develop: (work: W) => Promise<JobEnd<W, DeveloperAnswer>>;
  readonly review: (work: W) => Promise<JobEnd<W, ReviewOutput>>;
  /** Told of each round that did not pass. */
  readonly sentBack?: (work: W, source: string) => void;
};

type Source<W extends ChangeWork> =
  | NonNullable<W["feedback"]>["source"]
  | "job"
  | "patch"
  | "review";

/** What is due next. `check` is due before `review`, in a loop that has checks of its own. */
export type Next<W extends ChangeWork> =
  | { readonly to: "develop" | "check" | "review" | "pass"; readonly work: W }
  | {
      readonly to: "give-up";
      readonly work: W;
      readonly stage: Source<W>;
      readonly reason: string;
    }
  | { readonly to: "held" };

/** Comes between feedback and the note that a job stopped before it answered it. */
const stoppedJob = "\n\n[The last job did not finish this.]\n";

/** What a job is told that goes on from one that was stopped. */
export const unfinished = {
  source: "job",
  folders: [],
  text: "The job that wrote it was stopped before it finished. Finish the task from what is there.",
} as const satisfies Feedback;

const refusals = (work: ChangeWork) =>
  work.reviews.filter((review) => review.verdict === "revise").length;

/** Sends a change back to its developer, or gives it up when the rounds are used. */
export function sendBack<W extends ChangeWork>(
  work: W,
  feedback: NonNullable<W["feedback"]>,
  rules: Pick<RoundRules, "rounds" | "findings">,
  sentBack?: Bench<W>["sentBack"],
): Next<W> {
  const { findings } = rules;
  let left = work;
  let told = feedback;
  if (findings !== undefined) {
    const open = withFinding(findings, work.open, feedback);
    left = { ...work, open };
    told = { ...feedback, ...allOpen(findings, open, findings.standing) };
  }
  sentBack?.(left, feedback.source);
  if (left.rounds < rules.rounds)
    return { to: "develop", work: { ...left, feedback: told, reply: null } };
  const reason = `after ${left.rounds} rounds: ${told.text.slice(0, 2000)}`;
  return { to: "give-up", work: left, stage: feedback.source, reason };
}

/** One round of the developer. */
export async function developRound<W extends ChangeWork>(
  bench: Bench<W>,
  rules: RoundRules,
  before: W,
): Promise<Next<W>> {
  const end = await bench.develop(before);
  if (end.kind === "held") return { to: "held" };
  const { feedback } = before;
  const done = { ...end.work, rounds: before.rounds + 1 };
  if (end.kind === "failed") {
    if (rules.failedRound === "give-up")
      return { to: "give-up", work: done, stage: "job", reason: end.reason };
    if (rules.findings !== undefined) {
      const text = `The job did not finish: ${end.reason}`;
      return sendBack(done, { source: "job", text, folders: [] }, rules, bench.sentBack);
    }
    // What the job was to answer is still open.
    const open = feedback ?? unfinished;
    const stopped = `${feedback === null ? "" : `${unfinished.text}\n`}It stopped with: `;
    const text = `${open.text.split(stoppedJob)[0]!}${stoppedJob}${stopped}${end.reason}`;
    return sendBack(done, { ...open, text }, rules, bench.sentBack);
  }
  const { made, moved, changed, reason, summary } = end.answer;
  if (!made) {
    if (before.rounds > 0 && rules.declinedRevision === "pass") return { to: "pass", work: done };
    const why = `the developer could not do the task: ${reason}`;
    return { to: "give-up", work: done, stage: "job", reason: why };
  }
  const work = {
    ...done,
    unchecked: before.unchecked || moved,
    summary,
    reply: feedback === null ? null : reason,
  };
  if (!changed)
    return { to: "give-up", work, stage: "patch", reason: "the developer changed nothing" };
  if (rules.afterLastRefusal === "one-more-round" && refusals(work) >= rules.refusals)
    return { to: "pass", work };
  if (work.unchecked) return { to: "check", work };
  // Nothing changed in answer to the feedback: a reviewer may be convinced by the reply, a check
  // cannot.
  if (feedback?.source === "review") return { to: "review", work };
  if (feedback?.source === "job") return { to: "check", work };
  return {
    to: "give-up",
    work,
    stage: feedback?.source ?? "patch",
    reason: `the developer changed nothing in answer to: ${feedback?.text.slice(0, 2000)}`,
  };
}

/** One review of the change. */
export async function reviewRound<W extends ChangeWork>(
  bench: Bench<W>,
  rules: RoundRules,
  before: W,
): Promise<Next<W>> {
  const end = await bench.review(before);
  if (end.kind === "held") return { to: "held" };
  if (end.kind === "failed") {
    if (rules.failedReview === "pass") return { to: "pass", work: end.work };
    const reason = `the review failed: ${end.reason}`;
    return { to: "give-up", work: end.work, stage: "job", reason };
  }
  const { verdict, findings } = end.answer;
  const work = { ...end.work, reviews: [...before.reviews, end.answer] };
  if (verdict === "approve") return { to: "pass", work: { ...work, feedback: null } };
  const asked = refusals(work);
  if (rules.afterLastRefusal === "give-up" && asked >= rules.refusals) {
    const reason = `${asked} reviews asked for changes; the last: ${findings.join("; ")}`;
    return { to: "give-up", work, stage: "review", reason };
  }
  const text = findings.map((finding) => `- ${finding}`).join("\n");
  return sendBack(work, { source: "review", text, folders: [] }, rules, bench.sentBack);
}

/** All rounds in one go, for a loop that neither stores its state nor checks between two jobs. */
export async function runRounds<W extends ChangeWork>(
  bench: Bench<W>,
  rules: RoundRules,
  work: W,
): Promise<Next<W>> {
  let next: Next<W> = { to: "develop", work };
  while (next.to === "develop" || next.to === "check" || next.to === "review") {
    next =
      next.to === "develop"
        ? await developRound(bench, rules, next.work)
        : await reviewRound(bench, rules, next.work);
  }
  return next;
}

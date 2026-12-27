import type { CoverageOutcome } from "../coverage/coverage-report.js";
import type { QuotaWaitMark } from "../diagnosis/cluster-diagnosis.js";
import type { GoalStage } from "../evals/eval-record.js";
import type { ReviewOutput } from "../repair/review.js";
import type { GoalFile, SourceGoal } from "./goal-file.js";
import type { StepModels } from "./goal-history.js";
import type { GoalPlan, PlannedTest } from "./goal-schemas.js";
import type { TestCounts } from "./goal-tests.js";
import type { ModelAssessment } from "./model-assessment.js";
import type { StyleReport } from "./style-report.js";

/** The nodes of the goal stage that do its work, in the order a step passes them. */
export const goalPhases = [
  "cover",
  "assess",
  "audit",
  "test_baseline",
  "plan_step",
  "challenge",
  "develop",
  "check",
  "review",
  "prove",
  "widen",
  "promote",
  "roll_back",
] as const;
export type GoalPhase = (typeof goalPhases)[number];

/** Why the developer gets another round. */
export type GoalFeedback = {
  readonly source:
    | "job"
    | "patch"
    | "build"
    | "progress"
    | "guard"
    | "tests"
    | "review"
    | "saves"
    | "screens";
  readonly text: string;
  /** Folders the developer may read for it, such as the capture run that shows a difference. */
  readonly folders: readonly string[];
};

/** One task toward the goal, from its plan to its promotion or rejection. */
export type GoalStep = {
  readonly number: number;
  /** `goal-<number>`: the step's name in the thread, its commits and its widening. */
  readonly id: string;
  /** Where the step's source, build, checks and proofs are. */
  readonly folder: string;
  readonly plan: GoalPlan | null;
  readonly challenges: readonly ReviewOutput[];
  /** The most changed lines the plan should need. */
  readonly sizeLimit: number;
  /** The accepted commit the step starts at, and its own last commit. */
  readonly start: string;
  readonly tip: string | null;
  /** Whether the developer changed something since the last check. */
  readonly unchecked: boolean;
  /** Rounds of the developer so far. */
  readonly rounds: number;
  readonly summary: string | null;
  /** What the developer said to the last feedback. */
  readonly reply: string | null;
  readonly feedback: GoalFeedback | null;
  readonly reviews: readonly ReviewOutput[];
  readonly after: ModelAssessment | null;
  /** The met goals that the last build broke; absent when it broke none. */
  readonly breaks?: readonly string[];
  readonly change: {
    readonly files: number;
    readonly added: number;
    readonly removed: number;
  } | null;
  readonly style: StyleReport | null;
  /** The tests that accepted steps named, which this one has to keep; absent in an older thread. */
  readonly keptTests?: readonly PlannedTest[];
  /** Those of them whose text the change alters. */
  readonly changedTests?: readonly string[];
  /** How many tests of each project ran on the change. */
  readonly testCounts: TestCounts;
  /** The records of the step's jobs, and the last one of the developer. */
  readonly records: readonly string[];
  readonly devRecord: string | null;
  /** The capture run whose saved characters matched. */
  readonly savesRun: string | null;
  readonly spentMs: number;
  readonly rejection: {
    readonly stage: GoalStage;
    readonly reason: string;
    readonly executionFailure: boolean;
  } | null;
  /** The only files and folders it may change, for a task whose engine takes in nothing else. */
  readonly onlyFiles?: readonly string[];
};

/** A step on which nothing has been done yet. */
export function newStep(
  given: Pick<GoalStep, "number" | "id" | "folder" | "sizeLimit" | "keptTests" | "start">,
): GoalStep {
  return {
    ...given,
    plan: null,
    challenges: [],
    tip: null,
    unchecked: false,
    rounds: 0,
    summary: null,
    reply: null,
    feedback: null,
    reviews: [],
    after: null,
    change: null,
    style: null,
    testCounts: {},
    records: [],
    devRecord: null,
    savesRun: null,
    spentMs: 0,
    rejection: null,
  };
}

/** A finished step, as the thread's outcome, the planner and the loop see it. */
export type GoalStepSummary = {
  readonly id: string;
  readonly title: string | null;
  readonly preparatory: boolean;
  readonly outcome: "promoted" | "rejected";
  readonly stage: GoalStage | null;
  readonly reason: string | null;
  readonly summary: string | null;
  readonly commit: string | null;
  readonly before: number;
  readonly after: number | null;
  readonly change: GoalStep["change"];
  readonly style: StyleReport | null;
  readonly rounds: number;
  readonly sizeLimit: number;
  readonly records: readonly string[];
  readonly models: StepModels;
  readonly savesCompared: boolean;
  /** The met goals it could not be built without breaking; absent when that is not why it ended. */
  readonly breaks?: readonly string[];
  /** Whether captures failed to run, which needs a person; the change is then not to blame. */
  readonly executionFailure: boolean;
};

/**
 * `met` needs the compiled code to show it and the audit to find nothing; `unmet` ends the
 * thread's work.
 */
export type GoalStatus = "working" | "met" | "unmet";

/**
 * Where a thread's work on its goal stands; checkpointed with the thread. A goal of discoveries ends
 * where it is measured, so only one that changes the source gets as far as steps.
 */
export type GoalState<Goal extends GoalFile = SourceGoal> = {
  readonly goal: Goal;
  readonly status: GoalStatus;
  readonly reason: string | null;
  readonly next: GoalPhase;
  /**
   * What the cases compare with the original app, when the goal waits for that; null until it was
   * measured and when nothing is due, absent in a thread stored before it existed.
   */
  readonly coverage?: CoverageOutcome | null;
  readonly waiting: QuotaWaitMark | null;
  /** Model time of the goal's jobs, in milliseconds. */
  readonly spentMs: number;
  /** The assessment of the source accepted so far, and of the one the thread started with. */
  readonly assessment: ModelAssessment | null;
  readonly first: ModelAssessment | null;
  /** What an audit found although the compiled code meets the goal. */
  readonly audit: ReviewOutput | null;
  readonly auditRecords: readonly string[];
  readonly step: GoalStep | null;
  readonly steps: readonly GoalStepSummary[];
  /** How many tests ran on the accepted source; null until the thread's first step. */
  readonly testBaseline: TestCounts | null;
  /** The tests that the accepted steps toward the goal named; absent in an older thread. */
  readonly plannedTests?: readonly PlannedTest[];
  /**
   * The run whose candidate side saved the characters with the accepted build, once one was
   * needed.
   */
  readonly savesBaseline: { readonly commit: string; readonly run: string } | null;
};

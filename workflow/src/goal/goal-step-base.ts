import type { GoalStage } from "../evals/eval-record.js";
import type { GoalOptions } from "../options/run-options.js";
import { sendBack, type RoundRules } from "../repair/develop-review.js";
import type { WideningInput } from "../widening/widening-service.js";
import type { GoalDependencies, GoalInput } from "./goal-service.js";
import type { GoalFeedback, GoalState, GoalStep } from "./goal-state.js";

export type StepWork = {
  readonly step: GoalStep;
  readonly settings: GoalOptions;
  readonly goal: GoalState;
};

/** How a step's rounds end: nothing after them would judge a change they left open. */
export const goalRules = ({ rounds, reviewRounds }: GoalOptions): RoundRules => ({
  rounds,
  refusals: reviewRounds,
  afterLastRefusal: "give-up",
  failedReview: "give-up",
  failedRound: "again",
  declinedRevision: "give-up",
});

/** What every phase of a step shares: its state, and the ways it goes on. */
export abstract class GoalStepBase {
  constructor(protected readonly dependencies: GoalDependencies) {}

  protected work({ goal, options }: GoalInput): StepWork {
    if (goal.step === null || options.goal == null)
      throw new Error("The goal has no step to work on.");
    return { step: goal.step, settings: options.goal, goal };
  }

  protected next(work: StepWork, change: Partial<GoalStep>, next: GoalState["next"]): GoalState {
    return { ...work.goal, step: { ...work.step, ...change }, next };
  }

  protected reject(
    work: StepWork,
    stage: GoalStage,
    reason: string,
    change: Partial<GoalStep> = {},
    executionFailure = false,
  ): GoalState {
    this.dependencies.log(`Goal step ${work.step.id}: given up at ${stage}: ${reason}`);
    return this.next(
      work,
      { ...change, rejection: { stage, reason, executionFailure } },
      "roll_back",
    );
  }

  protected sentBack(step: GoalStep, source: string): void {
    this.dependencies.log(`Goal step ${step.id}: round ${step.rounds} did not pass (${source}).`);
  }

  /** Sends the step back to its developer, or gives it up when the rounds are used. */
  protected back(
    work: StepWork,
    feedback: GoalFeedback,
    change: Partial<GoalStep> = {},
  ): GoalState {
    const step = { ...work.step, ...change };
    const next = sendBack(step, feedback, goalRules(work.settings), (now, source) =>
      this.sentBack(now, source),
    );
    if (next.to === "give-up")
      return this.reject({ ...work, step: next.work }, next.stage, next.reason);
    if (next.to !== "develop") throw new Error(`A step sent back is not due for ${next.to}.`);
    return this.next({ ...work, step: next.work }, {}, "develop");
  }

  protected wideningInput(
    { threadId, options, fingerprints, accepted, signal, widenings }: GoalInput,
    step: GoalStep,
  ): WideningInput {
    const widening = widenings[step.id];
    if (widening === undefined) throw new Error(`Goal step ${step.id} has no comparison.`);
    return {
      threadId,
      options,
      fingerprints,
      widening,
      accepted,
      ...(signal === undefined ? {} : { signal }),
    };
  }
}

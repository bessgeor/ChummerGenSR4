import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { threadBranches } from "../git/thread-source.js";
import {
  developRound,
  reviewRound,
  unfinished,
  type Bench,
  type DeveloperAnswer,
  type JobEnd,
} from "../repair/develop-review.js";
import { ReviewOutputSchema, validateReview, type ReviewOutput } from "../repair/review.js";
import { rulesOfFiles, rulesOfFolders } from "../repair/review-rules.js";
import { goalHistory, mayPrepare } from "./goal-history.js";
import { runGoalJob, type GoalJobRequest } from "./goal-jobs.js";
import {
  goalJobInputPath,
  goalPrompt,
  keepGoalJobInput,
  type StepQuestion,
} from "./goal-job-input.js";
import type { PlanBrief } from "./goal-prompts.js";
import { GoalChangeSchema, GoalPlanSchema, validateChange, validatePlan } from "./goal-schemas.js";
import type { GoalInput } from "./goal-service.js";
import type { GoalState, GoalStep } from "./goal-state.js";
import { taskFile } from "./goal-task.js";
import { restoreLineEndings } from "./line-endings.js";
import { goalRules, GoalStepBase, type StepWork } from "./goal-step-base.js";

/** A plan is made at most this many times before its step is given up. */
export const maximumPlans = 2;

/** What a job of a step gave: its answer, or the state to go on with when there is none. */
type Asked<T> =
  | { readonly kind: "answer"; readonly output: T; readonly work: StepWork }
  | { readonly kind: "failed"; readonly reason: string; readonly work: StepWork }
  | { readonly kind: "state"; readonly state: GoalState };

/** The phases of a step that ask an agent. */
export class GoalStepJobs extends GoalStepBase {
  /** Runs a job of the step, a second time when the first one fails and `again` allows it. */
  private async ask<T>(
    input: GoalInput,
    store: BaseStore,
    request: Omit<
      GoalJobRequest<T>,
      "kind" | "threadId" | "options" | "subject" | "logFolder" | "signal" | "prompt" | "keep"
    > & { readonly asked: StepQuestion },
    again: boolean,
  ): Promise<Asked<T>> {
    let work = this.work(input);
    const { options, threadId } = input;
    const { quota, now } = this.dependencies;
    const { asked, ...rest } = request;
    const { context, source } = rest;
    const { kind } = asked;
    const folder = dirname(work.step.folder);
    if (work.step.spentMs >= work.settings.stepMinutes * 60_000) {
      return {
        kind: "state",
        state: this.reject(
          work,
          "budget",
          `the ${work.settings.stepMinutes} model minutes of a step are spent`,
        ),
      };
    }
    let reason = "";
    for (let round = 0; round < (again ? 2 : 1); round++) {
      const result = await runGoalJob<T>(this.dependencies, store, {
        ...rest,
        kind,
        prompt: (paths) => goalPrompt(asked, context, paths),
        keep: (recordId) =>
          keepGoalJobInput(
            goalJobInputPath(folder, threadId, recordId),
            recordId,
            source.commit,
            asked,
            context,
          ),
        threadId,
        options,
        subject: work.step.id,
        logFolder: join(folder, "logs"),
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      });
      work = {
        ...work,
        step: {
          ...work.step,
          spentMs: work.step.spentMs + result.chargedMs,
          records: [...work.step.records, result.recordId],
        },
        goal: { ...work.goal, spentMs: work.goal.spentMs + result.chargedMs },
      };
      if (result.status === "quota") {
        const waiting = {
          job: kind,
          provider: options.agents.jobs[kind].provider,
          since: now().toISOString(),
          processId: quota.processId,
          message: result.reason,
        };
        return { kind: "state", state: { ...work.goal, step: work.step, waiting } };
      }
      quota.reset();
      if (result.status === "answered") return { kind: "answer", output: result.output, work };
      reason = result.reason;
    }
    return { kind: "failed", reason, work };
  }

  private modelContext(goal: GoalState): Record<string, string> {
    return { "model.json": readFileSync(goal.assessment!.report, "utf8") };
  }

  private async planBrief(input: GoalInput, store: BaseStore): Promise<PlanBrief> {
    const { goal, options } = input;
    const history = await goalHistory(store, goal.goal.name);
    const step = goal.step!;
    const challenge = step.challenges.at(-1);
    return {
      goal: goal.goal,
      assessment: goal.assessment!,
      audit: goal.audit,
      history,
      sizeLimit: step.sizeLimit,
      mayPrepare: mayPrepare(history),
      keptTests: (step.keptTests ?? []).map((test) => test.name),
      cases: this.dependencies.allCases(options.caseFile).map((item) => item.name),
      earlier:
        step.plan === null || challenge?.verdict !== "revise"
          ? null
          : { plan: step.plan, challenge },
    };
  }

  async plan(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const brief = await this.planBrief(input, store);
    const asked = await this.ask(
      input,
      store,
      {
        asked: { kind: "goal-plan", brief },
        source: { commit: this.work(input).step.start, branch: null },
        context: this.modelContext(input.goal),
        schema: GoalPlanSchema,
        validate: (plan) => validatePlan(plan, brief.goal, brief.cases, brief.mayPrepare),
      },
      true,
    );
    if (asked.kind === "state") return asked.state;
    if (asked.kind === "failed")
      return this.reject(asked.work, "job", `the planner failed: ${asked.reason}`);
    const plan = asked.output;
    if (plan.outcome === "stuck") return this.reject(asked.work, "plan", plan.reason);
    const { id, number, folder } = asked.work.step;
    // Beside the step's folder, which each check empties.
    writeFileSync(`${folder}-task.md`, taskFile(brief.goal, number, plan));
    this.dependencies.log(`Goal step ${id}: planned "${plan.title}".`);
    return this.next(asked.work, { plan }, "challenge");
  }

  async challenge(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const brief = await this.planBrief(input, store);
    const { step } = this.work(input);
    const asked = await this.ask(
      input,
      store,
      {
        asked: { kind: "goal-challenge", brief, plan: step.plan!, step: step.number },
        source: { commit: step.start, branch: null },
        context: this.modelContext(input.goal),
        schema: ReviewOutputSchema,
        validate: validateReview,
      },
      true,
    );
    if (asked.kind === "state") return asked.state;
    if (asked.kind === "failed")
      return this.reject(asked.work, "job", `the challenge of the plan failed: ${asked.reason}`);
    const challenges = [...step.challenges, asked.output];
    if (asked.output.verdict === "approve") return this.next(asked.work, { challenges }, "develop");
    if (challenges.length < maximumPlans) return this.next(asked.work, { challenges }, "plan_step");
    return this.reject(
      asked.work,
      "job",
      `its plan was refused ${challenges.length} times: ${asked.output.findings.join("; ")}`,
      { challenges },
    );
  }

  /** A round of the developer. */
  develop(input: GoalInput, store: BaseStore): Promise<GoalState> {
    return this.round(input, store, developRound);
  }

  review(input: GoalInput, store: BaseStore): Promise<GoalState> {
    return this.round(input, store, reviewRound);
  }

  /** One job of the shared rounds, whose end is the step's next phase. */
  private async round(
    input: GoalInput,
    store: BaseStore,
    run: typeof developRound,
  ): Promise<GoalState> {
    const { step, settings } = this.work(input);
    /** The goal as the job leaves it; `held` when a limit ended the round. */
    const left = { goal: input.goal, held: null as GoalState | null };
    const bench: Bench<GoalStep> = {
      develop: (work) => this.developJob(input, store, work, left),
      review: (work) => this.reviewJob(input, store, work, left),
      sentBack: (work, source) => this.sentBack(work, source),
    };
    const next = await run(bench, goalRules(settings), step);
    if (next.to === "held") return left.held!;
    const work = { step: next.work, settings, goal: left.goal };
    if (next.to === "give-up") return this.reject(work, next.stage, next.reason);
    return this.next(work, {}, next.to === "pass" ? "prove" : next.to);
  }

  /** The developer's work becomes a commit on the step's branch also when the job did not finish. */
  private async developJob(
    input: GoalInput,
    store: BaseStore,
    step: GoalStep,
    left: { goal: GoalState; held: GoalState | null },
  ): Promise<JobEnd<GoalStep, DeveloperAnswer>> {
    const { worktrees } = this.dependencies;
    const from = step.tip ?? step.start;
    let tip = from;
    const blobText = (path: string) => {
      const blob = worktrees.blob(step.start, path);
      return blob === null ? null : worktrees.read(blob).toString("utf8");
    };
    const asked = await this.ask(
      input,
      store,
      {
        asked: {
          kind: "goal-dev",
          goal: input.goal.goal,
          assessment: input.goal.assessment!,
          step,
          rules: rulesOfFolders(this.dependencies.reviewRules(), input.goal.goal.areas),
        },
        source: { commit: from, branch: threadBranches.goalStep(input.threadId, step.id) },
        context: this.modelContext(input.goal),
        readable: step.feedback?.folders ?? [],
        schema: GoalChangeSchema,
        validate: validateChange,
        collect: (folder, output) => {
          restoreLineEndings(folder, worktrees.stagedNames(folder, from), blobText);
          const text =
            `Goal step ${step.id}, round ` +
            `${step.rounds + 1}\n\n${output?.summary ?? "What the job left when it stopped."}\n`;
          tip = worktrees.commitAll(folder, text) ?? from;
        },
      },
      false,
    );
    if (asked.kind === "state") {
      // A usage limit stopped the job: its next run goes on from what it left, in the same round.
      const { state } = asked;
      const isLeft = state.waiting !== null && state.step !== null && tip !== from;
      const feedback = step.feedback ?? unfinished;
      left.held = isLeft
        ? { ...state, step: { ...state.step, tip, unchecked: true, feedback } }
        : state;
      return { kind: "held" };
    }
    left.goal = asked.work.goal;
    const work = {
      ...asked.work.step,
      tip: tip === step.start ? null : tip,
      unchecked: step.unchecked || tip !== from,
      devRecord: asked.work.step.records.at(-1)!,
    };
    if (asked.kind === "failed") return { kind: "failed", work, reason: asked.reason };
    const { outcome, reason, summary } = asked.output;
    const made = outcome === "changed";
    const answer = { made, moved: tip !== from, changed: tip !== step.start, reason, summary };
    return { kind: "answered", work, answer };
  }

  private async reviewJob(
    input: GoalInput,
    store: BaseStore,
    step: GoalStep,
    left: { goal: GoalState; held: GoalState | null },
  ): Promise<JobEnd<GoalStep, ReviewOutput>> {
    const { goal } = input;
    const { reviewRules, worktrees } = this.dependencies;
    const rules = rulesOfFiles(reviewRules(), worktrees.changes(step.start, step.tip!).map((file) => file.path));
    const asked = await this.ask(
      input,
      store,
      {
        asked: { kind: "goal-review", goal: goal.goal, before: goal.assessment!, step, rules },
        source: { commit: step.tip!, branch: null },
        context: {
          ...this.modelContext(goal),
          "change.diff": readFileSync(join(step.folder, "change.diff"), "utf8"),
          "model-after.json": readFileSync(step.after!.report, "utf8"),
        },
        schema: ReviewOutputSchema,
        validate: validateReview,
      },
      true,
    );
    if (asked.kind === "state") {
      left.held = asked.state;
      return { kind: "held" };
    }
    left.goal = asked.work.goal;
    const work = asked.work.step;
    return asked.kind === "failed"
      ? { kind: "failed", work, reason: asked.reason }
      : { kind: "answered", work, answer: asked.output };
  }
}

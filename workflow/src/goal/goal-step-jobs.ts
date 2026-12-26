import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { threadBranches } from "../git/thread-source.js";
import { ReviewOutputSchema, validateReview } from "../repair/review.js";
import { goalHistory, mayPrepare } from "./goal-history.js";
import { runGoalJob, type GoalJobRequest } from "./goal-jobs.js";
import {
  goalJobInputPath,
  goalPrompt,
  keepGoalJobInput,
  type GoalQuestion,
} from "./goal-job-input.js";
import type { PlanBrief } from "./goal-prompts.js";
import { GoalChangeSchema, GoalPlanSchema, validateChange, validatePlan } from "./goal-schemas.js";
import type { GoalInput } from "./goal-service.js";
import type { GoalFeedback, GoalState } from "./goal-state.js";
import { restoreLineEndings } from "./line-endings.js";
import { GoalStepBase, type StepWork } from "./goal-step-base.js";

/** A plan is made at most this many times before its step is given up. */
export const maximumPlans = 2;

/** Comes between feedback and the note that a job stopped before it answered it. */
const stoppedJob = "\n\n[The last job did not finish this.]\n";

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
    > & { readonly asked: GoalQuestion },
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
    this.dependencies.log(`Goal step ${asked.work.step.id}: planned "${plan.title}".`);
    return this.next(asked.work, { plan }, "challenge");
  }

  async challenge(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const brief = await this.planBrief(input, store);
    const { step } = this.work(input);
    const asked = await this.ask(
      input,
      store,
      {
        asked: { kind: "goal-challenge", brief, plan: step.plan! },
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

  /**
   * A round of the developer, whose work becomes a commit on the step's branch also when the job
   * did not finish.
   */
  async develop(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const { worktrees } = this.dependencies;
    const { step } = this.work(input);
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
    const unfinished: GoalFeedback = {
      source: "job",
      folders: [],
      text: "The job that wrote it was stopped before it finished. Finish the task from what is there.",
    };
    if (asked.kind === "state") {
      // A usage limit stopped the job: its next run goes on from what it left, in the same round.
      const { state } = asked;
      if (state.waiting === null || state.step === null || tip === from) return state;
      return {
        ...state,
        step: { ...state.step, tip, unchecked: true, feedback: step.feedback ?? unfinished },
      };
    }
    const { work } = asked;
    const devRecord = work.step.records.at(-1)!;
    const done = {
      ...work,
      step: {
        ...work.step,
        rounds: step.rounds + 1,
        tip: tip === step.start ? null : tip,
        unchecked: step.unchecked || tip !== from,
        devRecord,
      },
    };
    if (asked.kind === "failed") {
      // What the job was to answer is still open.
      const open = step.feedback ?? unfinished;
      const stopped = `${step.feedback === null ? "" : `${unfinished.text}\n`}It stopped with: `;
      const text = `${open.text.split(stoppedJob)[0]!}${stoppedJob}${stopped}${asked.reason}`;
      return this.back(done, { ...open, text });
    }
    const { outcome, reason, summary } = asked.output;
    if (outcome === "stuck")
      return this.reject(done, "job", `the developer could not do the task: ${reason}`);
    const answered = {
      ...done,
      step: { ...done.step, summary, reply: step.feedback === null ? null : reason },
    };
    if (tip === step.start) return this.reject(answered, "patch", "the developer changed nothing");
    if (answered.step.unchecked) return this.next(answered, {}, "check");
    // Nothing changed in answer to the feedback: a reviewer may be convinced by the reply, a
    // check cannot.
    if (step.feedback?.source === "review") return this.next(answered, {}, "review");
    if (step.feedback?.source === "job") return this.next(answered, {}, "check");
    return this.reject(
      answered,
      step.feedback?.source ?? "patch",
      `the developer changed nothing in answer to: ${step.feedback?.text.slice(0, 2000)}`,
    );
  }

  async review(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const { step, settings, goal } = this.work(input);
    const diff = readFileSync(join(step.folder, "change.diff"), "utf8");
    const asked = await this.ask(
      input,
      store,
      {
        asked: { kind: "goal-review", goal: goal.goal, before: goal.assessment!, step },
        source: { commit: step.tip!, branch: null },
        context: {
          ...this.modelContext(goal),
          "change.diff": diff,
          "model-after.json": readFileSync(step.after!.report, "utf8"),
        },
        schema: ReviewOutputSchema,
        validate: validateReview,
      },
      true,
    );
    if (asked.kind === "state") return asked.state;
    if (asked.kind === "failed")
      return this.reject(asked.work, "job", `the review failed: ${asked.reason}`);
    const reviews = [...step.reviews, asked.output];
    if (asked.output.verdict === "approve")
      return this.next(asked.work, { reviews, feedback: null }, "prove");
    const refusals = reviews.filter((review) => review.verdict === "revise").length;
    const text = asked.output.findings.map((finding) => `- ${finding}`).join("\n");
    if (refusals >= settings.reviewRounds) {
      return this.reject(
        asked.work,
        "review",
        `${refusals} reviews asked for changes; the last: ${asked.output.findings.join("; ")}`,
        { reviews },
      );
    }
    return this.back(asked.work, { source: "review", text, folders: [] }, { reviews });
  }
}

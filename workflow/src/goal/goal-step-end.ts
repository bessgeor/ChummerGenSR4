import { rmSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { findRecord, setLabels } from "../evals/eval-record.js";
import { recordStep, type StepModels } from "./goal-history.js";
import type { GoalInput, GoalUpdate } from "./goal-service.js";
import type { GoalStep, GoalStepSummary } from "./goal-state.js";
import { wholePlan } from "./goal-task.js";
import { GoalStepBase, type StepWork } from "./goal-step-base.js";

/** The end of a step: its promotion or its rollback, and what is remembered of it. */
export class GoalStepEnd extends GoalStepBase {
  async promote(input: GoalInput, store: BaseStore): Promise<GoalUpdate> {
    const work = this.work(input);
    const { step, goal } = work;
    const { update, accepted } = await this.dependencies.widening.promote(
      this.wideningInput(input, step),
      store,
    );
    const widenings = { [step.id]: update };
    if (accepted === null)
      return {
        widenings,
        goal: this.reject(work, "promote", update.rejection?.reason ?? "nothing to commit"),
      };
    const models = await this.record(input, store, step, "promoted");
    const commit = accepted.commit!;
    const after = { ...step.after!, commit };
    return {
      widenings,
      accepted,
      goal: {
        // A new audit looks at the new source.
        ...goal,
        step: null,
        next: "assess",
        audit: null,
        assessment: after,
        steps: [...goal.steps, summaryOf(work, "promoted", commit, models)],
        savesBaseline: { commit, run: step.savesRun! },
        testBaseline: step.testCounts,
        quickTests: step.quickTests ?? null,
        plannedTests: [...(goal.plannedTests ?? []), ...wholePlan(step.plan!).tests],
      },
    };
  }

  async rollBack(input: GoalInput, store: BaseStore): Promise<GoalUpdate> {
    const work = this.work(input);
    const { step, goal } = work;
    const widening = input.widenings[step.id];
    this.dependencies.host.stopTests(join(step.folder, "source"));
    const rolled =
      widening === undefined
        ? null
        : await this.dependencies.widening.rollBack(this.wideningInput(input, step), store);
    this.dependencies.worktrees.remove(join(step.folder, "source"));
    rmSync(join(step.folder, "build"), {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
    const models = await this.record(input, store, step, "rejected");
    return {
      goal: {
        ...goal,
        step: null,
        next: "assess",
        steps: [...goal.steps, summaryOf(work, "rejected", null, models)],
      },
      ...(rolled === null ? {} : { widenings: { [step.id]: rolled.update } }),
    };
  }

  /**
   * Labels the records of the step's jobs with what became of it, and adds the step to the goal's
   * history.
   */
  private async record(
    { goal, threadId }: GoalInput,
    store: BaseStore,
    step: GoalStep,
    outcome: "promoted" | "rejected",
  ): Promise<StepModels> {
    const concludedUtc = this.dependencies.now().toISOString();
    const stage = step.rejection?.stage ?? null;
    const reason = step.rejection?.reason ?? null;
    const executionFailure = step.rejection?.executionFailure ?? false;
    const leftBefore = goal.assessment!.uses;
    const leftAfter = step.after?.uses ?? null;
    const models: StepModels = { plan: null, challenge: null, develop: null, review: null };
    for (const recordId of step.records) {
      const record = await findRecord(store, recordId);
      if (record.jobKind === "goal-plan") models.plan = record.agent.model;
      if (record.jobKind === "goal-challenge") models.challenge = record.agent.model;
      if (record.jobKind === "goal-dev") models.develop = record.agent.model;
      if (record.jobKind === "goal-review") models.review = record.agent.model;
      await setLabels(store, record, {
        goal: {
          goal: goal.goal.name,
          outcome,
          stage,
          reason,
          leftBefore,
          leftAfter,
          rounds: step.rounds,
          executionFailure,
          labelledUtc: concludedUtc,
        },
      });
    }
    await recordStep(store, {
      schemaVersion: 1,
      goal: goal.goal.name,
      thread: threadId,
      step: step.id,
      title: step.plan?.title ?? null,
      preparatory: step.plan?.preparatory ?? false,
      ...(step.plan == null ? {} : { tests: wholePlan(step.plan).tests }),
      outcome,
      stage,
      reason,
      executionFailure,
      leftBefore,
      leftAfter,
      changedLines: step.change === null ? null : step.change.added + step.change.removed,
      sizeLimit: step.sizeLimit,
      rounds: step.rounds,
      modelMilliseconds: step.spentMs,
      models,
      concludedUtc,
      style:
        step.style === null
          ? null
          : {
              longFiles: step.style.longFiles.length,
              partialTypes: step.style.partialTypes.length,
              wideLines: step.style.wideLines.reduce((sum, file) => sum + file.count, 0),
            },
    });
    return models;
  }
}

function summaryOf(
  { step, goal }: StepWork,
  outcome: "promoted" | "rejected",
  commit: string | null,
  models: StepModels,
): GoalStepSummary {
  return {
    id: step.id,
    title: step.plan?.title ?? null,
    preparatory: step.plan?.preparatory ?? false,
    outcome,
    stage: step.rejection?.stage ?? null,
    reason: step.rejection?.reason ?? null,
    summary: step.summary,
    commit,
    before: goal.assessment!.uses,
    after: step.after?.uses ?? null,
    change: step.change,
    style: step.style,
    rounds: step.rounds,
    sizeLimit: step.sizeLimit,
    records: step.records,
    models,
    savesCompared: step.savesRun !== null,
    executionFailure: step.rejection?.executionFailure ?? false,
    ...(step.rejection?.stage === "guard" ? { breaks: step.breaks ?? [] } : {}),
  };
}

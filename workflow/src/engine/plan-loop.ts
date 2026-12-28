import { basename, dirname, join } from "node:path";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { BaseCheckpointSaver, BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import type { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { threadBranches } from "../git/thread-source.js";
import type { GoalInput } from "../goal/goal-service.js";
import {
  goalJobInputPath,
  goalPrompt,
  goalQuestionVersion,
  keepGoalJobInput,
  type GoalContext,
  type SliceQuestion,
} from "../goal/goal-job-input.js";
import {
  runGoalJob,
  type GoalJobDependencies,
  type GoalJobRequest,
} from "../goal/goal-jobs.js";
import type { SliceBrief } from "../goal/slice-prompts.js";
import { recursionLimit } from "../graph/run-workflow.js";
import { SetupError } from "../host/setup-error.js";
import { ReviewOutputSchema, validateReview } from "../repair/review.js";
import { engineRecords } from "./proofs.js";
import type { GsdPath } from "./gsd-path.js";
import { PhaseDriver } from "./phase-driver.js";
import { isPlanned, readRecords, sliceErrors, takePlan, type EngineRecords } from "./slice-files.js";
import { apart } from "./step-graph.js";

/** A slice is planned at most this many times before a person has to look. */
export const maximumSlicePlans = 3;

/** What the planner answers; its plan lies in the files it wrote. */
export const SlicePlanSchema = z.strictObject({
  outcome: z.enum(["planned", "stuck"]),
  summary: z.string().min(1),
});

export type PlanInput = Pick<GoalInput, "threadId" | "options"> & {
  readonly brief: SliceBrief;
  /** The model's measured report, for the jobs' context. */
  readonly report: string;
  /** The engine's project, whose goal is decided: a worktree of the thread's repository. */
  readonly project: string;
  /** Where the harness keeps the jobs' inputs and logs. */
  readonly records: string;
  /** Why a person has to approve the goal first, null while they have (`goal-approval.ts`). */
  readonly approvalGap: () => string | null;
};

export type PlanDependencies = GoalJobDependencies & {
  readonly engine: Pick<GsdPath, "run" | "variables" | "skill">;
  readonly quota: Pick<QuotaWaiter, "wait" | "reset" | "processId">;
  readonly checkpointer: BaseCheckpointSaver;
  readonly store: BaseStore;
};

export type PlanEnd = {
  /** Why there is no approved plan; null when the build can start. */
  readonly reason: string | null;
  /** Whether a person has to approve the goal, after which the planning goes on when run again. */
  readonly needsApproval: boolean;
  readonly spentMs: number;
  /** The records of the jobs. */
  readonly jobs: readonly string[];
};

const phases = ["plan", "challenge", "approve"] as const;
type Phase = (typeof phases)[number];

const PlanAnnotation = Annotation.Root({
  next: Annotation<Phase | "over">(),
  /** The process that ran into a usage limit; null when nothing waits. */
  waiting: Annotation<string | null>(),
  /** The commit that is planned on. */
  head: Annotation<string>(),
  plans: Annotation<number>(),
  /** What was wrong with the last plan, for the next one. */
  findings: Annotation<readonly string[]>(),
  reason: Annotation<string | null>(),
  spentMs: Annotation<number>(),
  jobs: Annotation<readonly string[]>(),
});
type Position = typeof PlanAnnotation.State;
type Change = Partial<Position>;

/** The goal is not the approved one. The planning stays where it is until a person approved it. */
class ApprovalMissing extends Error {}

/**
 * Has GSD Path's planner turn an approved goal into the tasks of its next slice. GSD Path's gate
 * and the harness's own rules check the files, another agent attacks the plan, and only a plan
 * without an open finding is approved. No person approves it: they approved the goal. Each step is
 * a checkpoint, and each may run twice.
 */
export async function planSlice(
  dependencies: PlanDependencies,
  input: PlanInput,
  signal: AbortSignal,
): Promise<PlanEnd> {
  const { engine, quota, checkpointer, store, log } = dependencies;
  const { threadId, options, brief, project, records, approvalGap } = input;
  const driver = new PhaseDriver(engine, project);

  const requireApproval = () => {
    const gap = approvalGap();
    if (gap !== null) throw new ApprovalMissing(gap);
  };
  const over = (reason: string): Change => {
    log(`The planning stops: ${reason}`);
    return { next: "over", reason };
  };

  type Request<T> = Pick<GoalJobRequest<T>, "schema" | "validate" | "source" | "context"> &
    Partial<Pick<GoalJobRequest<T>, "collect" | "files" | "readable">> & {
      readonly kind: "goal-plan" | "goal-challenge";
      readonly asked: SliceQuestion;
    };
  /** Runs a job, a second time when the first one fails; `then` goes on with its answer. */
  const ask = async <T>(
    position: Position,
    { asked, ...request }: Request<T>,
    then: (output: T) => Change | Promise<Change>,
  ): Promise<Change> => {
    let { spentMs, jobs } = position;
    const { context, files } = request;
    const kept: GoalContext = { ...context, ...files };
    let reason = "";
    for (let round = 0; round < 2; round++) {
      const result = await runGoalJob<T>(dependencies, store, {
        ...request,
        threadId,
        options,
        subject: "slice",
        promptVersion: goalQuestionVersion(asked),
        logFolder: join(records, "logs"),
        prompt: (paths) => goalPrompt(asked, context, paths),
        keep: (id) => {
          const path = goalJobInputPath(records, threadId, id);
          keepGoalJobInput(path, id, request.source.commit, asked, kept);
        },
        signal,
      });
      spentMs += result.chargedMs;
      jobs = [...jobs, result.recordId];
      if (result.status === "quota") return { spentMs, jobs, waiting: quota.processId };
      quota.reset();
      if (result.status === "answered") return { spentMs, jobs, ...(await then(result.output)) };
      reason = result.reason;
    }
    return { spentMs, jobs, ...over(`the ${request.kind} job failed twice: ${reason}`) };
  };

  /** Sends the plan back to the planner, or gives it up when it was planned often enough. */
  const sendBack = (plans: number, findings: readonly string[]): Change => {
    if (plans >= maximumSlicePlans)
      return over(`the plan was refused ${plans} times: ${findings.join("; ")}`);
    log(`Plan ${plans} of the slice is sent back with ${findings.length} findings.`);
    return { next: "plan", findings };
  };

  const plan = async (position: Position): Promise<Change> => {
    requireApproval();
    const { phase, status } = await driver.state(signal);
    if (phase === "decide" && status === "done")
      await driver.move("planning started", "plan", "active", signal);
    else if (phase !== "plan" || status !== "active")
      throw new SetupError(`GSD Path is at ${phase}/${status}, where no plan can be made.`);
    const head = await driver.head();
    const { findings } = position;
    let written: EngineRecords = {};
    return ask(
      position,
      {
        kind: "goal-plan",
        asked: { kind: "slice-plan", brief, skill: engine.skill, findings },
        source: { commit: head, branch: threadBranches.goalStep(threadId, "slice") },
        context: { "model.json": input.report },
        files: readRecords(project),
        readable: [engine.skill],
        schema: SlicePlanSchema,
        validate: () => [],
        collect: (folder) => void (written = readRecords(folder)),
      },
      async ({ outcome, summary }) => {
        if (outcome === "stuck") return over(`the planner knows no task: ${summary}`);
        const plans = position.plans + 1;
        let problems = takePlan(project, written);
        if (problems.length === 0) problems = sliceErrors(project, brief.goal, brief.cases);
        if (problems.length === 0) {
          const gap = await driver.planGap(signal);
          if (gap !== null) problems = [`GSD Path's check of the plan failed: ${gap}`];
        }
        if (problems.length > 0) return { head, plans, ...sendBack(plans, problems) };
        log(`Plan ${plans} of the slice passed its checks: ${summary}`);
        return { head, plans, next: "challenge", findings: [] };
      },
    );
  };

  const challenge = (position: Position): Promise<Change> => {
    const shown = Object.entries(readRecords(project)).filter(
      ([path]) => isPlanned(path) || /\/(?:INTENT|SYNTHESIS)\.md$/.test(path),
    );
    const context = Object.fromEntries(shown.map(([path, text]) => [basename(path), text]));
    return ask(
      position,
      {
        kind: "goal-challenge",
        asked: { kind: "slice-challenge", brief },
        source: { commit: position.head, branch: null },
        context: { "model.json": input.report, ...context },
        schema: ReviewOutputSchema,
        validate: validateReview,
      },
      ({ verdict, findings }) =>
        verdict === "approve" ? { next: "approve" } : sendBack(position.plans, findings),
    );
  };

  const approve = async ({ head }: Position): Promise<Change> => {
    requireApproval();
    const { phase, status } = await driver.state(signal);
    // A harness that stopped right after it finds the plan approved already.
    if (phase !== "plan" || status !== "done") await driver.approvePlan(head, signal);
    log("The plan of the slice is approved.");
    return { next: "over", reason: null };
  };

  const wait = async ({ waiting }: Position): Promise<Change> => {
    await quota.wait([waiting!], signal);
    return { waiting: null };
  };

  const route = ({ next, waiting }: Position) =>
    waiting !== null ? "wait" : next === "over" ? END : next;
  const targets: (Phase | "wait" | typeof END)[] = [...phases, "wait", END];
  const graph = new StateGraph(PlanAnnotation)
    .addNode("plan", plan)
    .addNode("challenge", challenge)
    .addNode("approve", approve)
    .addNode("wait", wait)
    .addConditionalEdges(START, route, targets)
    .addConditionalEdges("plan", route, targets)
    .addConditionalEdges("challenge", route, targets)
    .addConditionalEdges("approve", route, targets)
    .addConditionalEdges("wait", route, targets)
    .compile({ checkpointer });

  const configurable = { thread_id: `${threadId}/plan` };
  const saved = () => apart(() => graph.getState({ configurable }));
  const start: Position = {
    next: "plan",
    waiting: null,
    head: "",
    plans: 0,
    findings: [],
    reason: null,
    spentMs: 0,
    jobs: [],
  };
  try {
    const { values, next } = await saved();
    const isNew = !("next" in values);
    const run = { configurable, recursionLimit, durability: "sync", signal } as const;
    const end =
      !isNew && next.length === 0
        ? (values as Position)
        : await apart(() => graph.invoke(isNew ? start : null, run));
    const { reason, spentMs, jobs } = end;
    return { reason, needsApproval: false, spentMs, jobs };
  } catch (error) {
    if (!(error instanceof ApprovalMissing)) throw error;
    log(`The planning waits: ${error.message}`);
    const { spentMs = 0, jobs = [] } = (await saved()).values as Partial<Position>;
    return { reason: error.message, needsApproval: true, spentMs, jobs };
  }
}

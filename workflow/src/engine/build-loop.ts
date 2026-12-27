import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { recursionLimit } from "../graph/run-workflow.js";
import type { GoalFeedback, GoalState } from "../goal/goal-state.js";
import { SetupError } from "../host/setup-error.js";
import { BuildDriver, reasonsOf, type Receipt } from "./build-driver.js";
import {
  enginePhase,
  planOf,
  readTasks,
  reviewDepth,
  successCriteria,
} from "./engine-files.js";
import type { GsdPath } from "./gsd-path.js";
import { apart, type StepState } from "./step-graph.js";
import { openTaskDesk, type TaskDesk } from "./task-desk.js";
import { taskBuilder, taskStep, type EngineWorkDependencies, type Wave } from "./task-work.js";
import { waveChecker, waveStep } from "./wave-check.js";
import { keepReview, reviewCommand, writeReview, type ReviewDepth } from "./wave-review.js";

export type BuildInput = Omit<Wave, "planOf"> & {
  /** The engine's project with the approved plan: a worktree of the thread's repository. */
  readonly project: string;
  /** Where the harness keeps what belongs to this build and is not the project's. */
  readonly records: string;
  /** The most tasks that are built at once. */
  readonly capacity: number;
  /** Why a person has to approve the goal first, null while they have (`goal-approval.ts`). */
  readonly approvalGap: () => string | null;
  /** How long one call of the engine watches the tasks before it reports, in seconds. */
  readonly patience?: number;
};

export type BuildEnd = {
  /** What became of the tasks together, every check passed; it can be promoted. */
  readonly built: StepState | null;
  /** Why nothing was built; null when it was. */
  readonly reason: string | null;
  /** Whether a check could not run to its end, so that the build goes on when it is run again. */
  readonly executionFailure: boolean;
  /** Whether a person has to approve the goal, after which the build goes on when run again. */
  readonly needsApproval: boolean;
  /** Model time of all jobs, also of tasks that were built side by side. */
  readonly spentMs: number;
};

const phases = ["round", "check", "review", "repair", "complete"] as const;
type Phase = (typeof phases)[number];

const BuildAnnotation = Annotation.Root({
  next: Annotation<Phase | "over">(),
  /** The wave of the plan, and how often it is reviewed with the coming review. */
  wave: Annotation<number>(),
  cycle: Annotation<number>(),
  /** The wave whose tasks are built: `wave` itself, or the one with its repairs. */
  building: Annotation<number>(),
  /** What the tasks are measured against: the result of the last wave that passed. */
  goal: Annotation<GoalState>(),
  problem: Annotation<GoalFeedback | null>(),
  built: Annotation<StepState | null>(),
  reason: Annotation<string | null>(),
});
type Position = typeof BuildAnnotation.State;

/** Ends of a task's command that say nothing about the task: it was stopped from outside. */
const stopped = /^child exited |^child wrapper exited|^child returned no RESULT line/;
const stillActive = /previous child is active/;

/** An end that nothing has to be done for before the build can go on. */
const noWait = { executionFailure: false, needsApproval: false } as const;

/** How often in a row the engine may stand still before a person has to look. */
const mostRetries = 5;

/**
 * Has GSD Path build an approved plan, one wave after the other: it hands the tasks out and takes
 * them in, the harness builds them, checks what they make together and gives the verdict, and what
 * was refused comes back as repair tasks. Each step is a checkpoint, and each may run twice.
 */
export async function runBuild(
  dependencies: EngineWorkDependencies & { readonly engine: Pick<GsdPath, "run" | "variables"> },
  input: BuildInput,
  signal: AbortSignal,
): Promise<BuildEnd> {
  const { checkpointer, engine, log } = dependencies;
  const { project, records, capacity, patience = 60, approvalGap, ...shared } = input;
  const driver = new BuildDriver(engine, project, patience);
  const reviews = join(records, "reviews");
  const tasksOf = () => readTasks(project);
  const wave: Wave = { ...shared, planOf: (task) => planOf(tasksOf(), task) };
  const check = waveChecker(dependencies, wave);

  /** The goal as the tasks that are built now see it. */
  let current = input.goal;
  let desk: TaskDesk | null = null;
  const openDesk = async () =>
    (desk ??= await openTaskDesk(records, (request, ended) =>
      taskBuilder(dependencies, { ...wave, goal: current })(request, ended),
    ));

  const over = (reason: string): Partial<Position> => {
    log(`The build stops: ${reason}`);
    return { next: "over", reason };
  };

  /** Deals with what a round reports; null when the next round goes on with it. */
  const settle = async (receipt: Receipt, failure: unknown): Promise<string | null> => {
    if (failure !== null) throw failure;
    for (const { task_id: task } of receipt.questions) {
      log(`Task ${task} waited for the harness and goes on.`);
      await driver.goOn(task, signal);
    }
    for (const item of receipt.blocked) {
      const reason = item.reason ?? "";
      if (stillActive.test(reason)) await sleep(2000, undefined, { signal });
      else if (item.task_id !== undefined && stopped.test(reason)) {
        log(`Task ${item.task_id} was stopped and starts again: ${reason}.`);
        await driver.release(item, signal);
      } else if (item.task_id !== undefined && reason.startsWith("child returned blocked")) {
        const step = await taskStep(dependencies, wave, item.task_id);
        const { stage, reason: why } = step?.rejection ?? { stage: "develop", reason };
        return `task ${item.task_id} was given up at ${stage}: ${why}`;
      } else throw new SetupError(`GSD Path's build stopped: ${reasonsOf(receipt)}`);
    }
    return null;
  };

  /** Before each wave, and before what was built counts. */
  const requireApproval = () => {
    const gap = approvalGap();
    if (gap !== null) throw new ApprovalMissing(gap);
  };

  const round = async ({ building, goal }: Position): Promise<Partial<Position>> => {
    requireApproval();
    current = goal;
    const { command, failure } = await openDesk();
    const isDone = () =>
      tasksOf().every((task) => task.wave !== building || task.status === "done");
    for (let retries = 0; retries <= mostRetries; ) {
      signal.throwIfAborted();
      const receipt = await driver.round(building, command, capacity, signal);
      if (receipt.status === "done" && isDone()) return { next: "check" };
      if (receipt.status === "in-flight" && failure() === null) continue;
      const reason = await settle(receipt, failure());
      if (reason !== null) return over(reason);
      retries += 1;
    }
    throw new SetupError(`GSD Path's wave ${building} did not go on after ${mostRetries} retries.`);
  };

  const depthOf = (number: number): ReviewDepth => {
    const depth = reviewDepth(project, number);
    if (depth === "full" || depth === "verify-only") return depth;
    throw new SetupError(`Wave ${number} asks for a ${depth} review, which the harness has not.`);
  };

  const landedTasks = () => tasksOf().filter((task) => task.status === "done");

  const checkWave = async ({ wave: number, cycle }: Position): Promise<Partial<Position>> => {
    const commit = await driver.head();
    const ids = landedTasks().map((task) => task.id);
    const depth = depthOf(number);
    const isReviewed = depth === "full";
    const landed = { wave: number, folder: project, commit, tasks: ids, isReviewed };
    const verdict = await check(landed, signal);
    if (verdict.executionFailure)
      throw new CheckFailure(`wave ${number} could not be checked: ${verdict.problem!.text}`);
    const tasks = tasksOf().filter((task) => task.wave === number);
    const criteria = successCriteria(project);
    const { problem } = verdict;
    const reviewed = { wave: number, cycle, depth, tasks, criteria, problem };
    keepReview(reviews, commit, reviewed);
    if (!isReviewed) writeReview(project, reviewed);
    return { next: "review", problem, built: problem === null ? verdict.state : null };
  };

  /** Has GSD Path take the verdict in. Without a reviewer it leaves the file to the harness. */
  const handOver = async ({ wave: number, cycle, problem }: Position): Promise<void> => {
    if (depthOf(number) === "verify-only") {
      // The checkpoint of a refusal comes with its repair tasks.
      if (problem === null)
        await driver.keepRecords(`build: record wave ${number} cycle ${cycle} review`, signal);
      return;
    }
    let receipt: Receipt;
    do {
      signal.throwIfAborted();
      receipt = await driver.review(number, cycle, reviewCommand(reviews), signal);
    } while (receipt.status === "in-flight");
    if (receipt.status !== (problem === null ? "pass" : "blocked") || receipt.blocked.length > 0)
      throw new SetupError(`GSD Path did not take the review: ${reasonsOf(receipt)}`);
  };

  const review = async (position: Position): Promise<Partial<Position>> => {
    const { wave: number, problem, built, goal } = position;
    await handOver(position);
    if (problem !== null) return { next: "repair" };
    const later = tasksOf().filter((task) => task.wave > number && !task.isRepair);
    if (later.length === 0) return { next: "complete" };
    const wave = Math.min(...later.map((task) => task.wave));
    const { after, testCounts, plan } = built!.goal.step!;
    const plannedTests = [...(input.goal.plannedTests ?? []), ...plan!.tests];
    const next = { ...goal, assessment: after!, testBaseline: testCounts, plannedTests };
    return { next: "round", wave, building: wave, cycle: 1, goal: next };
  };

  const repair = async ({ wave: number, cycle, problem }: Position): Promise<Partial<Position>> => {
    const receipt = await driver.repairTasks(number, cycle, signal);
    if (receipt.escalation.length > 0)
      return over(`wave ${number} still fails after ${cycle} reviews: ${problem!.text}`);
    if (receipt.plan_wave === undefined || receipt.status === "blocked")
      throw new SetupError(`GSD Path wrote no repair of wave ${number}: ${reasonsOf(receipt)}`);
    log(`Wave ${number}: its repair is wave ${receipt.plan_wave}.`);
    return { next: "round", building: receipt.plan_wave, cycle: cycle + 1 };
  };

  const complete = async (): Promise<Partial<Position>> => {
    requireApproval();
    // A harness that stopped right after it finds the project already past its build.
    if (enginePhase(project) === "build") {
      const receipt = await driver.complete(signal);
      if (receipt.status !== "done")
        throw new SetupError(`GSD Path does not call the build complete: ${reasonsOf(receipt)}`);
    }
    return { next: "over", reason: null };
  };

  const route = ({ next }: Position) => (next === "over" ? END : next);
  const targets: (Phase | typeof END)[] = [...phases, END];
  const graph = new StateGraph(BuildAnnotation)
    .addNode("round", round)
    .addNode("check", checkWave)
    .addNode("review", review)
    .addNode("repair", repair)
    .addNode("complete", complete)
    .addConditionalEdges(START, route, targets)
    .addConditionalEdges("round", route, targets)
    .addConditionalEdges("check", route, targets)
    .addConditionalEdges("review", route, targets)
    .addConditionalEdges("repair", route, targets)
    .addConditionalEdges("complete", route, targets)
    .compile({ checkpointer });

  const configurable = { thread_id: `${input.threadId}/build` };
  /** Every step that jobs worked on: the tasks', and the waves' for their reviews. */
  const steps = async () => {
    const tasks = tasksOf();
    const waves = [...new Set(tasks.map((task) => task.wave))];
    const all = await Promise.all([
      ...tasks.map((task) => taskStep(dependencies, wave, task.id)),
      ...waves.map((number) => waveStep(dependencies, wave, number)),
    ]);
    return all.filter((step) => step !== null);
  };
  /** The result with the records and the model time of the whole build. */
  const ended = async (end: Omit<BuildEnd, "spentMs">): Promise<BuildEnd> => {
    const worked = await steps();
    const spentMs = worked.reduce((sum, step) => sum + step.spentMs, 0);
    if (end.built === null) return { ...end, spentMs };
    const { goal } = end.built;
    const records = [...new Set(worked.flatMap((step) => step.records))];
    const step = { ...goal.step!, records, spentMs };
    return { ...end, spentMs, built: { ...end.built, goal: { ...goal, step } } };
  };
  try {
    const saved = await apart(() => graph.getState({ configurable }));
    const first = Math.min(...tasksOf().map((task) => task.wave));
    const start: Position = {
      next: "round",
      wave: first,
      building: first,
      cycle: 1,
      goal: input.goal,
      problem: null,
      built: null,
      reason: null,
    };
    const options = { configurable, recursionLimit, durability: "sync", signal } as const;
    const isNew = !("next" in saved.values);
    const end =
      !isNew && saved.next.length === 0
        ? (saved.values as Position)
        : await apart(() => graph.invoke(isNew ? start : null, options));
    const built = end.reason === null ? end.built : null;
    return await ended({ ...noWait, built, reason: end.reason });
  } catch (error) {
    const executionFailure = error instanceof CheckFailure;
    const needsApproval = error instanceof ApprovalMissing;
    if (!executionFailure && !needsApproval) throw error;
    log(`The build waits: ${error.message}`);
    return await ended({ built: null, reason: error.message, executionFailure, needsApproval });
  } finally {
    await (desk as TaskDesk | null)?.close();
  }
}

/** The goal is not the approved one. The build stays where it is until a person approved it. */
class ApprovalMissing extends Error {}

/** A check that could not run to its end. The build stays where it is, and checks again. */
class CheckFailure extends Error {}

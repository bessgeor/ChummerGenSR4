import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { BaseCheckpointSaver, BaseStore } from "@langchain/langgraph-checkpoint";
import type { Worktrees } from "../git/worktrees.js";
import type { GoalPlan } from "../goal/goal-schemas.js";
import type { GoalInput, GoalService } from "../goal/goal-service.js";
import { newStep, type GoalPhase, type GoalState, type GoalStep } from "../goal/goal-state.js";
import { recursionLimit } from "../graph/run-workflow.js";
import type { BuildTask, TaskEnd, TaskRequest } from "./task-desk.js";

/** The phases of a goal's step that build one task; what comes after them is the wave's. */
const taskPhases: readonly GoalPhase[] = ["develop", "check", "review"];

/** What the tasks of a wave have in common: the thread's state, and the source it starts from. */
export type Wave = Omit<GoalInput, "signal"> & {
  /** The most changed lines a task should need. */
  readonly sizeLimit: number;
  readonly planOf: (task: string) => GoalPlan;
  /** Where the tasks' source, builds and checks are. */
  readonly folderOf: (task: string) => string;
};

export type TaskWorkDependencies = {
  readonly goal: Pick<GoalService, "run" | "waitForQuota">;
  readonly worktrees: Pick<Worktrees, "changes" | "commitTree" | "mergedOnto" | "place" | "tree">;
  readonly checkpointer: BaseCheckpointSaver;
  readonly store: BaseStore;
  readonly log: (line: string) => void;
};

const TaskState = Annotation.Root({ goal: Annotation<GoalState>() });

/** Where a task's state goes on: a wait for the subscription, its next phase, or its end. */
function route({ goal }: typeof TaskState.State): "phase" | "wait" | typeof END {
  if (goal.waiting !== null) return "wait";
  return taskPhases.includes(goal.next) ? "phase" : END;
}

/**
 * Builds a task of the engine with the rounds of a goal's step: develop, check and review. Each
 * finished round is a checkpoint, from which a task goes on that was stopped.
 */
export function taskBuilder(dependencies: TaskWorkDependencies, wave: Wave): BuildTask {
  const { goal, worktrees, checkpointer, store, log } = dependencies;
  const { sizeLimit, planOf, folderOf, ...shared } = wave;

  const graph = new StateGraph(TaskState)
    .addNode("phase", async (state: typeof TaskState.State, { signal }) => {
      const input = { ...shared, goal: state.goal, ...(signal === undefined ? {} : { signal }) };
      return { goal: (await goal.run(state.goal.next, input, store)).goal as GoalState };
    })
    .addNode("wait", async (state: typeof TaskState.State, { signal }) => ({
      goal: (await goal.waitForQuota(state.goal, signal)) as GoalState,
    }))
    .addConditionalEdges(START, route, ["phase", "wait", END])
    .addConditionalEdges("phase", route, ["phase", "wait", END])
    .addConditionalEdges("wait", route, ["phase", "wait", END])
    .compile({ checkpointer });

  const fresh = ({ task, base }: TaskRequest): GoalState => {
    const plan = planOf(task);
    const step = newStep({
      number: Number(task.slice(1)),
      id: `task-${task}`,
      folder: folderOf(task),
      sizeLimit,
      keptTests: wave.goal.plannedTests ?? [],
      start: base,
    });
    return { ...wave.goal, step: { ...step, plan, onlyFiles: plan.files }, next: "develop" };
  };

  /** What a stopped task had done, on the commit it now starts from; null when that clashes. */
  const moved = (step: GoalStep, next: GoalPhase, { task, base }: TaskRequest): GoalState | null => {
    if (step.tip === null) return null;
    const text = `Task ${task}, what was done before it was stopped\n`;
    const whole = worktrees.commitTree(worktrees.tree(step.tip), step.start, text);
    const merged = worktrees.mergedOnto(base, whole);
    if ("conflicts" in merged) return null;
    const tip = worktrees.commitTree(merged.tree, base, text);
    return {
      ...wave.goal,
      step: { ...step, start: base, tip, unchecked: true, after: null },
      next: next === "develop" ? "develop" : "check",
    };
  };

  /** The state to start with, or null to go on from the last checkpoint. */
  const startOf = (saved: GoalState | undefined, request: TaskRequest): GoalState | null => {
    const step = saved?.step ?? null;
    if (saved === undefined || step === null || step.rejection !== null) return fresh(request);
    if (step.start === request.base) return null;
    const kept = moved(step, saved.next, request);
    log(
      `Task ${request.task}: the source changed since it was stopped; ` +
        (kept === null ? "it starts over." : "it goes on with what was done."),
    );
    return kept ?? fresh(request);
  };

  /** Puts the reviewed change into the engine's worktree. */
  const handOver = (step: GoalStep, request: TaskRequest): TaskEnd => {
    const paths = worktrees.changes(step.start, step.tip!).map((file) => file.path);
    worktrees.place(request.folder, step.tip!, paths);
    const { rounds, reviews, summary } = step;
    return { end: "ready", text: `${rounds} rounds, ${reviews.length} reviews. ${summary}` };
  };

  return async (request, signal) => {
    const configurable = { thread_id: `${wave.threadId}/${request.task}` };
    const saved = await graph.getState({ configurable });
    const start = startOf((saved.values as { goal?: GoalState }).goal, request);
    const isOver = start === null && saved.next.length === 0;
    const { goal: done } = isOver
      ? (saved.values as typeof TaskState.State)
      : await graph.invoke(start === null ? null : { goal: start }, {
          configurable,
          recursionLimit,
          durability: "sync",
          signal,
        });
    const step = done.step!;
    if (step.rejection === null) return handOver(step, request);
    const { stage, reason } = step.rejection;
    return { end: "blocked", text: `given up at ${stage}: ${reason.slice(0, 1000)}` };
  };
}

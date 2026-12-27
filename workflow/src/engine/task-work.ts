import type { Worktrees } from "../git/worktrees.js";
import type { GoalPlan } from "../goal/goal-schemas.js";
import type { GoalInput } from "../goal/goal-service.js";
import { newStep, type GoalPhase, type GoalState, type GoalStep } from "../goal/goal-state.js";
import { codeTree, keepProof } from "./proofs.js";
import { stepGraph, type StepGraphDependencies } from "./step-graph.js";
import type { BuildTask, TaskEnd, TaskRequest } from "./task-desk.js";

/** The phases of a goal's step that build one task; what comes after them is the wave's. */
const taskPhases: readonly GoalPhase[] = ["develop", "check", "review"];

/** What the tasks of a wave have in common: the thread's state, and the source it starts from. */
export type Wave = Omit<GoalInput, "signal"> & {
  /** The most changed lines a task should need. */
  readonly sizeLimit: number;
  readonly planOf: (task: string) => GoalPlan;
  /** Where the source, builds and checks of a task or a wave are. */
  readonly folderOf: (name: string) => string;
  /** Where the proofs of what was checked are kept. */
  readonly proofs: string;
};

export type EngineWorkDependencies = StepGraphDependencies & {
  readonly worktrees: Pick<Worktrees, "changes" | "commitTree" | "mergedOnto" | "place" | "tree">;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

/** A task's step as it last was; null when its work never started. */
export const taskStep = async (
  dependencies: StepGraphDependencies,
  wave: Wave,
  task: string,
): Promise<GoalStep | null> =>
  (await stepGraph(dependencies, wave, taskPhases).stateOf(task))?.goal.step ?? null;

/**
 * Builds a task of the engine with the rounds of a goal's step: develop, check and review. Each
 * finished round is a checkpoint, from which a task goes on that was stopped.
 */
export function taskBuilder(dependencies: EngineWorkDependencies, wave: Wave): BuildTask {
  const { worktrees, now, log } = dependencies;
  const { sizeLimit, planOf, folderOf, proofs } = wave;
  const { threadId, options, fingerprints, accepted, widenings } = wave;
  const graph = stepGraph(dependencies, { threadId, options, fingerprints }, taskPhases);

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

  /** Puts the reviewed change into the engine's worktree, with the proof the engine asks for. */
  const handOver = (step: GoalStep, request: TaskRequest): TaskEnd => {
    const { folder, task } = request;
    const paths = worktrees.changes(step.start, step.tip!).map((file) => file.path);
    worktrees.place(folder, step.tip!, paths);
    const tree = codeTree(folder, step.tip!);
    const provenUtc = now().toISOString();
    keepProof(proofs, { scope: "task", tree, of: `task ${task}`, provenUtc });
    const { rounds, reviews, summary } = step;
    return { end: "ready", text: `${rounds} rounds, ${reviews.length} reviews. ${summary}` };
  };

  return async (request, signal) => {
    const start = startOf((await graph.stateOf(request.task))?.goal, request);
    const state = start === null ? null : { goal: start, accepted, widenings };
    const { goal: done } = await graph.run(request.task, state, signal);
    const step = done.step!;
    if (step.rejection === null) return handOver(step, request);
    const { stage, reason } = step.rejection;
    return { end: "blocked", text: `given up at ${stage}: ${reason.slice(0, 1000)}` };
  };
}

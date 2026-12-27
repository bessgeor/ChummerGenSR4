import { newStep, type GoalFeedback, type GoalPhase, type GoalStep } from "../goal/goal-state.js";
import { wholePlan } from "../goal/goal-task.js";
import { acceptedCommit } from "../widening/widening-service.js";
import { codeSince, codeTree, keepProof } from "./proofs.js";
import { stepGraph, type StepState } from "./step-graph.js";
import { taskStep, type EngineWorkDependencies, type Wave } from "./task-work.js";

/** Every check of a goal's step. Each task was reviewed already, so the review is passed over. */
const wavePhases: readonly GoalPhase[] = ["check", "prove", "widen"];

export type LandedWave = {
  readonly wave: number;
  /** A worktree of the repository, and in it the commit with everything the engine took in. */
  readonly folder: string;
  readonly commit: string;
  /** Every task taken in since the accepted source, also those of earlier waves. */
  readonly tasks: readonly string[];
};

export type WaveVerdict = {
  /** Why the combined result is refused, for whoever repairs it; null when all checks passed. */
  readonly problem: GoalFeedback | null;
  /** Whether a check could not run to its end, which says nothing about the code. */
  readonly executionFailure: boolean;
  /** The checked step, which can be promoted when there is no problem. */
  readonly state: StepState;
};

/** The tasks as one step from the accepted source to the combined result. */
function combinedStep(landed: LandedWave, wave: Wave, start: string, tip: string, steps: GoalStep[]) {
  const plans = steps.map((step) => wholePlan(step.plan!));
  const all = <T>(items: readonly (readonly T[])[]) => [...new Set(items.flat())];
  const id = `wave-${landed.wave}`;
  const step = newStep({
    number: landed.wave,
    id,
    folder: wave.folderOf(id),
    sizeLimit: steps.reduce((sum, item) => sum + item.sizeLimit, 0),
    keptTests: wave.goal.plannedTests ?? [],
    start,
  });
  const files = all(plans.map((plan) => plan.files));
  return {
    ...step,
    tip,
    onlyFiles: files,
    summary: steps.map((item) => item.summary).join("\n"),
    devRecord: steps.at(-1)!.devRecord,
    records: all(steps.map((item) => item.records)),
    rounds: steps.reduce((sum, item) => sum + item.rounds, 0),
    spentMs: steps.reduce((sum, item) => sum + item.spentMs, 0),
    plan: {
      ...plans[0]!,
      title: plans.length === 1 ? plans[0]!.title : `${plans.length} tasks up to wave ${landed.wave}`,
      reason: plans.map((plan) => plan.reason).join("\n"),
      instructions: all(plans.map((plan) => plan.instructions)),
      serves: all(plans.map((plan) => plan.serves)),
      acceptance: all(plans.map((plan) => plan.acceptance)),
      tests: plans.flatMap((plan) => plan.tests),
      files,
      preparatory: plans.every((plan) => plan.preparatory),
      cases: all(plans.map((plan) => plan.cases)),
    },
  } satisfies GoalStep;
}

/**
 * Runs every check once on what the tasks of a wave make together, which no task's own check has
 * seen: the build, the goal's measure, the met goals, all tests, the saved characters and the
 * comparison with the original. When all pass it keeps the proof for that code. Each finished
 * check is a checkpoint; the same code is not checked twice.
 */
export function waveChecker(dependencies: EngineWorkDependencies, wave: Wave) {
  const { worktrees, now, log } = dependencies;
  const { threadId, options, fingerprints, accepted, widenings, proofs } = wave;
  const shared = { threadId, options, fingerprints };
  const graph = stepGraph(dependencies, shared, wavePhases, { review: "prove" });

  return async (landed: LandedWave, signal: AbortSignal): Promise<WaveVerdict> => {
    const id = `wave-${landed.wave}`;
    const start = acceptedCommit(accepted);
    const tree = codeSince(landed.folder, start, landed.commit);
    const saved = (await graph.stateOf(id))?.goal.step ?? null;
    const isSame =
      saved !== null &&
      saved.start === start &&
      worktrees.tree(saved.tip!) === tree &&
      saved.rejection === null;
    let state: StepState | null = null;
    if (!isSame) {
      const steps: GoalStep[] = [];
      for (const task of landed.tasks) {
        const step = await taskStep(dependencies, wave, task);
        if (step === null) throw new Error(`Nothing is known of ${task}, which was taken in.`);
        steps.push(step);
      }
      const tip = worktrees.commitTree(tree, start, `Wave ${landed.wave}\n`);
      const step = combinedStep(landed, wave, start, tip, steps);
      state = { goal: { ...wave.goal, step, next: "check" }, accepted, widenings };
    }
    const done = await graph.run(id, state, signal);
    const { rejection, feedback } = done.goal.step!;
    const isProven = done.goal.next === "promote";
    if (isProven) {
      const provenUtc = now().toISOString();
      const proven = codeTree(landed.folder, landed.commit);
      keepProof(proofs, { scope: "whole", tree: proven, of: `wave ${landed.wave}`, provenUtc });
    }
    log(`Wave ${landed.wave}: ${isProven ? "all checks passed." : "its checks did not pass."}`);
    if (isProven) return { problem: null, executionFailure: false, state: done };
    return {
      problem: feedback ?? { source: "job", text: rejection!.reason, folders: [] },
      executionFailure: rejection?.executionFailure ?? false,
      state: done,
    };
  };
}

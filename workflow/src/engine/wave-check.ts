import { existsSync } from "node:fs";
import { join } from "node:path";
import { newStep, type GoalFeedback, type GoalPhase, type GoalStep } from "../goal/goal-state.js";
import { wholePlan } from "../goal/goal-task.js";
import { acceptedCommit } from "../widening/widening-service.js";
import { codeSince, codeTree, keepProof } from "./proofs.js";
import { stepGraph, type StepState } from "./step-graph.js";
import { taskStep, type EngineWorkDependencies, type Wave } from "./task-work.js";

/** Every check of a goal's step, and its review. */
const wavePhases: readonly GoalPhase[] = ["check", "review", "prove", "widen"];

const waveId = (wave: number) => `wave-${wave}`;

export type LandedWave = {
  readonly wave: number;
  /** A worktree of the repository, and in it the commit with everything the engine took in. */
  readonly folder: string;
  readonly commit: string;
  /** Every task taken in since the accepted source, also those of earlier waves. */
  readonly tasks: readonly string[];
  /** Whether the reviewer reads the combined change too; each task was reviewed by itself. */
  readonly isReviewed: boolean;
};

export type WaveVerdict = {
  /** Why the combined result is refused, for whoever repairs it; null when all checks passed. */
  readonly problem: GoalFeedback | null;
  /** Whether a check could not run to its end, which says nothing about the code. */
  readonly executionFailure: boolean;
  /** The checked step, which can be promoted when there is no problem. */
  readonly state: StepState;
};

/** Whether a job ended without an answer or without the time for one, which is no verdict either. */
const isUnfinished = ({ rejection, feedback }: GoalStep): boolean =>
  rejection === null
    ? feedback?.source === "job"
    : rejection.stage === "job" || rejection.stage === "budget";

/** The combined step of a wave as it last was; null when it was never checked. */
export const waveStep = async (
  dependencies: EngineWorkDependencies,
  wave: Wave,
  number: number,
): Promise<GoalStep | null> =>
  (await stepGraph(dependencies, wave, wavePhases).stateOf(waveId(number)))?.goal.step ?? null;

/** The tasks as one step from the accepted source to the combined result. */
function combinedStep(landed: LandedWave, wave: Wave, start: string, tip: string, steps: GoalStep[]) {
  const plans = steps.map((step) => wholePlan(step.plan!));
  const all = <T>(items: readonly (readonly T[])[]) => [...new Set(items.flat())];
  const id = waveId(landed.wave);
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
 * comparison with the original, and the review where the plan asks for one. When all pass it keeps
 * the proof for that code. Each finished check is a checkpoint; the same code is not checked
 * twice.
 */
export function waveChecker(dependencies: EngineWorkDependencies, wave: Wave) {
  const { worktrees, now, log } = dependencies;
  const { threadId, options, fingerprints, accepted, widenings, proofs } = wave;
  const shared = { threadId, options, fingerprints };

  return async (landed: LandedWave, signal: AbortSignal): Promise<WaveVerdict> => {
    const id = waveId(landed.wave);
    const skipped = landed.isReviewed ? {} : ({ review: "prove" } as const);
    const graph = stepGraph(dependencies, shared, wavePhases, skipped);
    const start = acceptedCommit(accepted);
    const tree = codeSince(landed.folder, start, landed.commit);
    const last = await graph.stateOf(id);
    const saved = last?.goal.step ?? null;
    const isSame =
      saved !== null && saved.start === start && worktrees.tree(saved.tip!) === tree;
    let state: StepState | null = null;
    if (isSame && saved.rejection?.executionFailure && existsSync(join(saved.folder, "build"))) {
      // Only what the desktop is needed for was disturbed; the rest and the review hold.
      const step = { ...saved, rejection: null };
      state = { ...last!, goal: { ...last!.goal, step, next: "prove" } };
    } else if (!isSame || saved.rejection !== null || isUnfinished(saved)) {
      const steps: GoalStep[] = [];
      for (const task of landed.tasks) {
        const step = await taskStep(dependencies, wave, task);
        if (step === null) throw new Error(`Nothing is known of ${task}, which was taken in.`);
        steps.push(step);
      }
      const tip = worktrees.commitTree(tree, start, `Wave ${landed.wave}\n`);
      const combined = combinedStep(landed, wave, start, tip, steps);
      // What earlier reviews of the wave cost and left behind still counts.
      const records = [...new Set([...combined.records, ...(saved?.records ?? [])])];
      const step = { ...combined, records, spentMs: saved?.spentMs ?? 0 };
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
      executionFailure: rejection?.executionFailure === true || isUnfinished(done.goal.step!),
      state: done,
    };
  };
}

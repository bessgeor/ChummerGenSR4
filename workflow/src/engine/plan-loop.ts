import { z } from "zod";
import { basename } from "node:path";
import type { SliceBrief } from "../goal/slice-prompts.js";
import { SetupError } from "../host/setup-error.js";
import { ReviewOutputSchema, validateReview } from "../repair/review.js";
import { readRecords } from "./engine-records.js";
import { PhaseDriver } from "./phase-driver.js";
import {
  PersonNeeded,
  phaseGraph,
  type Change,
  type PhaseDependencies,
  type PhaseWork,
  type Position,
} from "./phase-graph.js";
import { isPlanned, sliceErrors, takePlan } from "./slice-files.js";

/** What the planner answers; its plan lies in the files it wrote. */
export const SlicePlanSchema = z.strictObject({
  outcome: z.enum(["planned", "stuck"]),
  summary: z.string().min(1),
});

export type PlanInput = PhaseWork & {
  readonly brief: SliceBrief;
  /** Why a person has to approve the goal first, null while they have (`goal-approval.ts`). */
  readonly approvalGap: () => string | null;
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

/**
 * Has GSD Path's planner turn an approved goal into the tasks of its next slice. GSD Path's gate
 * and the harness's own rules check the files, another agent attacks the plan, and only a plan
 * without an open finding is approved. No person approves it: they approved the goal. Each step is
 * a checkpoint, and each may run twice.
 */
export async function planSlice(
  dependencies: PhaseDependencies,
  input: PlanInput,
  signal: AbortSignal,
): Promise<PlanEnd> {
  const { engine, log } = dependencies;
  const { brief, project, approvalGap } = input;
  const driver = new PhaseDriver(engine, project);
  const { over, sendBack, ask, start } = phaseGraph(dependencies, input, signal);

  const requireApproval = () => {
    const gap = approvalGap();
    if (gap !== null) throw new PersonNeeded(gap);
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
    const request = {
      kind: "goal-plan",
      asked: { kind: "slice-plan", brief, skill: engine.skill, findings },
      subject: "slice",
      commit: head,
      writes: true,
      schema: SlicePlanSchema,
      validate: () => [],
    } as const;
    return ask(position, [request], async ([answer]) => {
      if (answer === undefined) return {};
      const { output, written } = answer;
      if (output.outcome === "stuck") return over(`the planner knows no task: ${output.summary}`);
      const tries = position.tries + 1;
      let problems = takePlan(project, written);
      if (problems.length === 0) problems = sliceErrors(project, brief.goal, brief.cases);
      if (problems.length === 0) {
        const gap = await driver.planGap(signal);
        if (gap !== null) problems = [`GSD Path's check of the plan failed: ${gap}`];
      }
      if (problems.length > 0) return { head, ...sendBack("plan", tries, problems) };
      log(`Plan ${tries} of the slice passed its checks: ${output.summary}`);
      return { head, tries, next: "challenge", findings: [] };
    });
  };

  const challenge = (position: Position): Promise<Change> => {
    const shown = Object.entries(readRecords(project)).filter(
      ([path]) => isPlanned(path) || /\/(?:INTENT|SYNTHESIS)\.md$/.test(path),
    );
    const request = {
      kind: "goal-challenge",
      asked: { kind: "slice-challenge", brief },
      subject: "slice",
      commit: position.head,
      context: Object.fromEntries(shown.map(([path, text]) => [basename(path), text])),
      writes: false,
      schema: ReviewOutputSchema,
      validate: validateReview,
    } as const;
    return ask(position, [request], ([answer]) => {
      if (answer === undefined) return {};
      const { verdict, findings } = answer.output;
      if (verdict === "approve") return { next: "approve" };
      return sendBack("plan", position.tries, findings);
    });
  };

  const approve = async ({ head }: Position): Promise<Change> => {
    requireApproval();
    const { phase, status } = await driver.state(signal);
    // A harness that stopped right after it finds the plan approved already.
    if (phase !== "plan" || status !== "done") await driver.approvePlan(head, signal);
    log("The plan of the slice is approved.");
    return { next: "over", reason: null };
  };

  const { position, missing } = await start("plan", "plan", { plan, challenge, approve });
  const { spentMs, jobs } = position;
  return { reason: missing ?? position.reason, needsApproval: missing !== null, spentMs, jobs };
}

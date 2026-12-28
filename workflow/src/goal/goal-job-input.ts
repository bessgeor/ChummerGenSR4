import { join } from "node:path";
import type { ReviewRule } from "../repair/review-rules.js";
import { sha256Text } from "../steps/fingerprint.js";
import { writeDocument } from "../steps/write-document.js";
import type { SourceGoal } from "./goal-file.js";
import {
  auditPrompt,
  challengePrompt,
  developPrompt,
  goalPromptVersion,
  goalReviewPrompt,
  planPrompt,
  type GoalJobPaths,
  type PlanBrief,
} from "./goal-prompts.js";
import type { GoalPlan } from "./goal-schemas.js";
import type { GoalStep } from "./goal-state.js";
import type { ModelAssessment } from "./model-assessment.js";
import {
  intentPrompt,
  intentPromptVersion,
  type IntentBrief,
  type IntentQuestion,
} from "./intent-prompts.js";
import {
  sliceChallengePrompt,
  slicePlanPrompt,
  slicePromptVersion,
  type SliceBrief,
} from "./slice-prompts.js";

/** What a goal's job is asked: all its prompt is made of, besides the files of its context. */
export type GoalQuestion = StepQuestion | EngineQuestion;

/** What the jobs are asked that work on one step. */
export type StepQuestion =
  | { readonly kind: "goal-plan"; readonly brief: PlanBrief }
  | {
      readonly kind: "goal-challenge";
      readonly brief: PlanBrief;
      readonly plan: GoalPlan;
      /** The step's number. */
      readonly step: number;
    }
  | {
      readonly kind: "goal-dev";
      readonly goal: SourceGoal;
      readonly assessment: ModelAssessment;
      readonly step: GoalStep;
      /** Absent in an older kept input. */
      readonly rules?: readonly ReviewRule[];
    }
  | {
      readonly kind: "goal-review";
      readonly goal: SourceGoal;
      readonly before: ModelAssessment;
      readonly step: GoalStep;
      readonly rules?: readonly ReviewRule[];
    }
  | {
      readonly kind: "goal-audit";
      readonly goal: SourceGoal;
      readonly assessment: ModelAssessment;
      readonly longFiles: readonly string[];
    };

/** What the jobs are asked that carry out GSD Path's phases before the build. */
export type EngineQuestion =
  | {
      readonly kind: "slice-plan";
      readonly brief: SliceBrief;
      /** The folder of GSD Path's instructions. */
      readonly skill: string;
      readonly findings: readonly string[];
    }
  | { readonly kind: "slice-challenge"; readonly brief: SliceBrief }
  | (IntentQuestion & {
      readonly brief: IntentBrief;
      readonly skill: string;
      readonly findings: readonly string[];
    });

/** The files of a job's context folder, by name. */
export type GoalContext = Readonly<Record<string, string>>;

/** The prompt of a goal's job; the running job and one asked again later get it from here. */
export function goalPrompt(
  asked: GoalQuestion,
  context: GoalContext,
  paths: GoalJobPaths,
): string {
  switch (asked.kind) {
    case "goal-plan":
      return planPrompt(asked.brief, paths);
    case "goal-challenge":
      return challengePrompt(asked.brief, asked.plan, asked.step, paths);
    case "goal-dev":
      return developPrompt(asked.goal, asked.assessment, asked.step, paths, asked.rules);
    case "goal-review": {
      const { kind: _, ...brief } = asked;
      return goalReviewPrompt({ ...brief, diff: context["change.diff"]! }, paths);
    }
    case "goal-audit":
      return auditPrompt(asked.goal, asked.assessment, asked.longFiles, paths);
    case "slice-plan":
      return slicePlanPrompt(asked.brief, asked.skill, asked.findings, paths);
    case "slice-challenge":
      return sliceChallengePrompt(asked.brief, Object.keys(context), paths);
    default:
      return intentPrompt(asked, asked.brief, asked.skill, asked.findings, paths);
  }
}

/** The version of the prompt that a question gets. */
export function goalQuestionVersion({ kind }: GoalQuestion): string {
  if (kind.startsWith("goal-")) return goalPromptVersion;
  return kind.startsWith("slice-") ? slicePromptVersion : intentPromptVersion;
}

/**
 * What a goal's job saw, kept in the thread's folder so that the job can be asked again after its
 * step ended. The source is the commit, which the step's branch keeps.
 */
export type GoalJobInput = {
  readonly schemaVersion: 1;
  readonly recordId: string;
  readonly promptVersion: string;
  readonly commit: string;
  readonly asked: GoalQuestion;
  readonly context: GoalContext;
  /** The SHA-256 of the prompt with `source` and `context` as its folders. */
  readonly promptSha256: string;
};

/** The folders a kept prompt is hashed with, since a job's own ones are new each time. */
export const keptPaths: GoalJobPaths = { source: "source", context: "context" };

/** Where a job's input is kept, below the `goal` folder of its thread. */
export function goalJobInputPath(folder: string, threadId: string, recordId: string): string {
  const name = recordId.slice(threadId.length + 1).replaceAll("/", "-");
  return join(folder, "jobs", `${name}.json`);
}

export function keepGoalJobInput(
  path: string,
  recordId: string,
  commit: string,
  asked: GoalQuestion,
  context: GoalContext,
): void {
  writeDocument(path, {
    schemaVersion: 1,
    recordId,
    promptVersion: goalQuestionVersion(asked),
    commit,
    asked,
    context,
    promptSha256: sha256Text(goalPrompt(asked, context, keptPaths)),
  } satisfies GoalJobInput);
}

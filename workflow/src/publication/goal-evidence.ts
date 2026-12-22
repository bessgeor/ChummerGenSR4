import { join } from "node:path";
import { GoalDocumentSchema } from "../goal/goal-report.js";
import { describeStyle } from "../goal/style-report.js";
import { SetupError } from "../host/setup-error.js";
import { readDocument } from "../steps/read-document.js";

/** What a pull request says of a step toward a goal besides what it says of every fix. */
export type GoalEvidence = {
  /** The goal's title and the step's. */
  readonly title: string;
  readonly step: string;
  /** The folders the goal's steps may change. */
  readonly areas: readonly string[];
  readonly models: readonly { readonly step: string; readonly model: string | null }[];
  /** Forbidden uses of the compiled model before the step and after it. */
  readonly before: number;
  readonly after: number;
  readonly preparatory: boolean;
  readonly change: { readonly files: number; readonly added: number; readonly removed: number };
  readonly rounds: number;
  /** How the change keeps to the goal's preferences for new code. */
  readonly style: readonly string[];
};

/** Reads what the thread's `goal.json` says of its promoted step `stepId`. */
export function readGoalEvidence(threadFolder: string, stepId: string): GoalEvidence {
  const document = readDocument(join(threadFolder, "goal.json"), GoalDocumentSchema);
  const step = document.steps.find((item) => item.id === stepId);
  if (step?.outcome !== "promoted" || step.after === null || step.change === null) {
    throw new SetupError(`The thread's goal.json has no promoted step ${stepId}.`);
  }
  const { models } = step;
  return {
    title: document.title,
    step: step.title ?? stepId,
    areas: document.areas,
    models: [
      { step: "Planned it", model: models.plan },
      { step: "Challenged the plan", model: models.challenge },
      { step: "Wrote the change", model: models.develop },
      { step: "Reviewed it", model: models.review },
    ],
    before: step.before,
    after: step.after,
    preparatory: step.preparatory,
    change: step.change,
    rounds: step.rounds,
    style: step.style === null ? [] : describeStyle(step.style),
  };
}

const listed = 20;

export function progressLines(goal: GoalEvidence): string[] {
  const { files, added, removed } = goal.change;
  const fewer = goal.before - goal.after;
  return [
    `The compiled character model had ${goal.before} uses of XML and window code before, and ` +
      `has ${goal.after} now` +
      `${fewer === 0 && goal.preparatory ? "; this step prepares later ones" : ""}. ` +
      `The change took ${goal.rounds} ${goal.rounds === 1 ? "round" : "rounds"}: ${files} ` +
      `files, +${added} -${removed} lines.`,
    "",
    "The app's tests pass, and the changed app saves the test characters as before.",
    "",
    "Preferences for the code (they inform the review and refuse nothing):",
    "",
    ...goal.style.slice(0, listed).map((line) => `- ${line.replaceAll("`", "'")}`),
    ...(goal.style.length > listed ? [`- and ${goal.style.length - listed} more`] : []),
  ];
}

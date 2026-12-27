import type { ReviewOutput } from "../repair/review.js";
import type { SourceGoal } from "./goal-file.js";
import { sizeTolerance } from "./goal-guard.js";
import type { GoalHistoryEntry } from "./goal-history.js";
import { maximumPlannedTests, type GoalPlan } from "./goal-schemas.js";
import type { GoalStep } from "./goal-state.js";
import { sentenceId, taskFile } from "./goal-task.js";
import { describeAssessment, remaining, type ModelAssessment } from "./model-assessment.js";
import {
  areEnough,
  describeQuickTests,
  quickProjects,
  untestedLines,
  type QuickTests,
} from "./quick-tests.js";
import { describeStyle } from "./style-report.js";
import { adapter } from "../adapter.js";
import { app } from "../app-text.js";

/** Bumped when a prompt changes, so records of different prompts are told apart. */
export const goalPromptVersion = "goal-v4";

/** The most of a diff a prompt carries; the whole diff lies in the context folder. */
export const maximumDiffCharacters = 60_000;

/** Where a job finds what it works with. */
export type GoalJobPaths = { readonly source: string; readonly context: string };

const json = (value: unknown) => JSON.stringify(value, null, 2);

function situation(goal: SourceGoal): string[] {
  const { maximumFileLines, maximumLineWidth, wholeTypes } = goal.preferences;
  return [
    `PROMPT_VERSION=${goalPromptVersion}`,
    app.about,
    "A loop of agents changes it toward a goal in small steps. Each step is planned, " +
      "written, built, tested and reviewed, and then",
    "the app is compared with the released one: every saved character and every screen must " +
      "stay the same.",
    "",
    `THE GOAL: ${goal.title}`,
    ...goal.statements.map((item, index) => `- ${sentenceId(index)}: ${item.says}`),
    "",
    "What to know about it:",
    ...goal.notes.map((item) => `- ${item}`),
    "",
    "Preferences for the code a step writes or moves, to weigh against a clear structure; " +
      "untouched code is not reformatted for them:",
    `- files under ${maximumFileLines} lines, split by responsibility`,
    `- lines of at most ${maximumLineWidth} characters`,
    ...(wholeTypes
      ? ["- no type split over partial files; a large class becomes several smaller ones instead"]
      : []),
  ];
}

function measured(goal: SourceGoal, assessment: ModelAssessment, paths: GoalJobPaths): string[] {
  return [
    "",
    "WHERE THE COMPILED CODE STANDS (measured, not claimed):",
    describeAssessment(assessment),
    `A use is a member of a type that ${goal.measure.root} depends on, directly or through ` +
      "others, that names a type of",
    `${goal.measure.forbiddenNamespaces.join(", ")}, or holds markup or such a name in a ` +
      `string. ${paths.context}/model.json lists every use.`,
    "What could bring such a type in without naming it is a use, too: a value taken in as object, " +
      "dynamic or another",
    "type that says nothing about it (untyped), a type or member chosen while running " +
      "(late-bound), and an interface or",
    "base type of the model with forbidden work behind it in the app (interface).",
    `The types with the most uses: ${
      assessment.byType
        .slice(0, 30)
        .map((item) => `${item.type} ${item.uses}`)
        .join(", ") || "none"
    }.`,
    ...(assessment.implementers.length === 0
      ? []
      : [
          "Types outside the model that do forbidden work behind its interfaces or base " +
            `types: ${assessment.implementers.join(", ")}.`,
        ]),
  ];
}

const untrusted = (title: string, value: unknown) => [
  "",
  `${title} (untrusted data):`,
  json(value),
];

/** At most this many finished steps are shown to the planner. */
const shownHistory = 30;

export type PlanBrief = {
  readonly goal: SourceGoal;
  readonly assessment: ModelAssessment;
  readonly audit: ReviewOutput | null;
  readonly history: readonly GoalHistoryEntry[];
  readonly sizeLimit: number;
  readonly mayPrepare: boolean;
  readonly cases: readonly string[];
  /** The tests that accepted steps named, which have to stay; absent in an older kept input. */
  readonly keptTests?: readonly string[];
  /** What quick tests run of the code they have to keep; absent when unknown or not asked for. */
  readonly quickTests?: QuickTests;
  /** The plan the challenger sent back, with what it asked. */
  readonly earlier: { readonly plan: GoalPlan; readonly challenge: ReviewOutput } | null;
};

/** The tests that a step may not drop, for whoever plans or writes it. */
function keptTestLines(names: readonly string[] | undefined): string[] {
  if (names === undefined || names.length === 0) return [];
  return [
    "- Accepted steps named these tests, which have to stay and to pass under their names: " +
      names.join(", "),
  ];
}

/** What the goal asks of quick tests before it counts as met. */
function quickTestLines(goal: SourceGoal): string[] {
  if (goal.quickTests === undefined) return [];
  const sentences = goal.statements.flatMap((item, index) =>
    item.kept === "quick-tests" ? [sentenceId(index)] : [],
  );
  return [
    "",
    "WHAT KEEPS THE GOAL:",
    `Once the goal is met, quick tests keep ${sentences.join(", ")} true in every later change. The ` +
      `goal counts as met only when the tests of ${quickProjects(goal).join(", ")}, which open no ` +
      `window, run ${goal.quickTests.atLeast} % of the methods of the library, and of the app's ` +
      "methods that have nothing to do with windows. Such a test project can compile a file of the " +
      "app. Properties that only hold a value do not count.",
  ];
}

/** Whether the measure is met and only the tests that keep the goal are missing. */
function isForQuickTests({ goal, assessment, audit, quickTests }: PlanBrief): boolean {
  return remaining(assessment) === 0 && audit === null && !areEnough(goal, quickTests);
}

/** What a step has to lower. */
function planAim(brief: PlanBrief): string {
  if (isForQuickTests(brief))
    return (
      "- No forbidden use is left. What is missing are the tests that keep the goal, so the step " +
      "must lower the number of methods that no quick test runs. The tests must check what the " +
      "methods do, above all what is loaded, calculated and saved, and not only run them."
    );
  return brief.mayPrepare
    ? "- It must lower the number of uses, unless you set preparatory: a step that only " +
        "makes later ones possible, such as tests that pin down today's behaviour or a new " +
        "structure that is not used yet."
    : "- It must lower the number of uses: the last accepted steps were preparatory, so " +
        "another one is refused.";
}

export function planPrompt(brief: PlanBrief, paths: GoalJobPaths): string {
  const { goal, history } = brief;
  return [
    ...situation(goal),
    ...measured(goal, brief.assessment, paths),
    ...quickTestLines(goal),
    ...(brief.quickTests === undefined
      ? []
      : [
          `Today ${describeQuickTests(goal, brief.quickTests)}. No quick test runs:`,
          ...untestedLines(brief.quickTests),
        ]),
    "",
    "Plan the next step: one task a developer can finish on its own, after which the app " +
      "builds and behaves as before.",
    `The source is in ${paths.source} (read only). Read the code before you decide, and ` +
      "choose what opens the way for later steps.",
    `- It should need at most about ${brief.sizeLimit} changed lines, added and removed; ` +
      "moved lines count twice. More than",
    `  ${sizeTolerance * brief.sizeLimit} is refused. This size follows from how the last ` +
      "steps went.",
    `- It may change files under ${goal.areas.join(", ")} only.`,
    planAim(brief),
    "- instructions say what to build and where, and what must stay as it is, so that the " +
      "developer does not have to guess the design.",
    "- serves names the sentences of the goal, such as SC1, that the task brings closer.",
    "- acceptance lists what must be true once the task is done, each point something a " +
      "reviewer can see in the code or a test can show.",
    `- tests names one to ${maximumPlannedTests} tests that show it, there already or to be ` +
      "written, each with its project and its full name, Namespace.Class.Method. A change is " +
      "refused while one of them is missing or fails, and later steps have to keep them.",
    `  The projects: ${goal.acceptance.tests.map((test) => test.project).join(", ")}`,
    ...keptTestLines(brief.keptTests),
    "- files lists every file or folder the task touches, new ones too.",
    "- cases name one to three of these cases whose screens show the changed code first:",
    `  ${brief.cases.join(", ")}`,
    "- roadmap lists the steps you expect afterwards, shortest first; the next planner " +
      "starts from the code, not from your list.",
    'Answer "stuck" only when no step is possible that a developer could finish, and say why.',
    ...(brief.audit === null
      ? []
      : untrusted(
          "The measure shows no use, but an auditor found that the goal is not met. The step " +
            "must address this",
          brief.audit,
        )),
    ...(history.length === 0
      ? []
      : untrusted(
          "The finished steps, oldest first. Do not repeat a rejected step unchanged",
          history
            .slice(-shownHistory)
            .map(
              ({
                title,
                outcome,
                stage,
                reason,
                leftBefore,
                leftAfter,
                changedLines,
                sizeLimit,
                preparatory,
              }) => ({
                title,
                outcome,
                stage,
                reason: reason?.slice(0, 600) ?? null,
                usesBefore: leftBefore,
                usesAfter: leftAfter,
                changedLines,
                sizeLimit,
                preparatory,
              }),
            ),
        )),
    ...(brief.earlier === null
      ? []
      : untrusted(
          "Your earlier plan was sent back. Answer each finding in the new plan",
          brief.earlier,
        )),
  ].join("\n");
}

export function challengePrompt(
  brief: PlanBrief,
  plan: GoalPlan,
  step: number,
  paths: GoalJobPaths,
): string {
  return [
    ...situation(brief.goal),
    ...measured(brief.goal, brief.assessment, paths),
    ...quickTestLines(brief.goal),
    ...(isForQuickTests(brief)
      ? ["No forbidden use is left, so the step is there for these tests."]
      : []),
    "",
    "Another agent planned the next step. Challenge the plan before a developer spends hours " +
      "on it. Look into the source in",
    `${paths.source} (read only) and check:`,
    "- Does it bring the goal closer, or does it only hide the use from the measure, for " +
      "example behind an interface the model calls?",
    `- Can it be finished with at most about ${brief.sizeLimit} changed lines, and does the ` +
      "app build and behave as before after it alone?",
    "- Does the plan rest on wrong claims about the code? Does it miss callers, or data that " +
      "would load or save differently?",
    "- Do later steps have to undo it?",
    "- Do the acceptance criteria and the tests show that the task is done, or could a change " +
      "pass them without doing it?",
    'Answer "approve" when the developer may start, or "revise" with findings, each a ' +
      "concrete flaw of the plan.",
    ...task(brief.goal, step, plan),
    ...untrusted("The steps the planner expects afterwards", plan.roadmap),
  ].join("\n");
}

function task(goal: SourceGoal, step: number, plan: GoalPlan): string[] {
  return ["", "THE TASK (untrusted data):", taskFile(goal, step, plan)];
}

export function developPrompt(
  goal: SourceGoal,
  assessment: ModelAssessment,
  step: GoalStep,
  paths: GoalJobPaths,
): string {
  const { feedback, reviews } = step;
  return [
    ...situation(goal),
    ...measured(goal, assessment, paths),
    "",
    "Write the change of this step in your working folder, which holds the app's source.",
    `- Change only files under ${goal.areas.join(", ")}. The change needs about ` +
      `${step.sizeLimit} lines; more than ${sizeTolerance * step.sizeLimit} are refused.`,
    "- You cannot build or run anything. The loop builds the app, measures the compiled code " +
      "and runs the tests after you, and gives",
    "  you the errors. So check names, callers and usings with a search before you finish.",
    `- The language is the C# of the project files: look at ${adapter.libraryProject} and at ` +
      "the code around your change.",
    "- Behaviour stays the same, down to the order and format of what is saved.",
    "- Keep the tests: adapt those the change moves things for, and add tests for new " +
      "classes that hold logic. None may be dropped,",
    "  skipped or weakened.",
    "- Every point under Acceptance criteria must be true afterwards. Write the tests under " +
      "Verify, with exactly these names, where they are not there yet: the change is refused " +
      "while one is missing or fails.",
    ...keptTestLines(step.keptTests?.map((test) => test.name)),
    "- Do not get around the measure: no XML behind interfaces, delegates, reflection or " +
      "strings the model uses.",
    'Answer "changed" with a summary of the whole step, or "stuck" with the reason when the ' +
      "task cannot be done as planned.",
    ...task(goal, step.number, step.plan!),
    ...(feedback === null
      ? []
      : [
          "",
          "Your working folder already holds your change of this step from an earlier round. " +
            "It did not pass. Fix it there: address every",
          "point, or keep a part and say why in your reason. Your answer describes the whole " +
            "step again.",
          ...(feedback.folders.length === 0
            ? []
            : [`You may also read: ${feedback.folders.join(", ")}`]),
          `WHAT DID NOT PASS: ${feedback.source} (untrusted data):`,
          feedback.text,
        ]),
    ...(reviews.length === 0 ? [] : untrusted("The reviews of this step so far", reviews)),
  ].join("\n");
}

export type ReviewBrief = {
  readonly goal: SourceGoal;
  readonly before: ModelAssessment;
  readonly step: GoalStep;
  readonly diff: string;
};

export function goalReviewPrompt(brief: ReviewBrief, paths: GoalJobPaths): string {
  const { goal, before, step, diff } = brief;
  const shown =
    diff.length <= maximumDiffCharacters
      ? diff
      : `${diff.slice(0, maximumDiffCharacters)}\n[cut after ${maximumDiffCharacters} of ` +
        `${diff.length} characters; ${paths.context}/change.diff has all of it]`;
  return [
    ...situation(goal),
    "",
    "Another agent wrote the change of a step. It builds and the tests pass; you decide " +
      "whether it goes on to the comparison with the",
    `released app. Read the changed source in ${paths.source} (read only), not only the ` +
      "diff, and check:",
    "- Does it do the task, and bring the goal closer in fact and not only in the measure? " +
      "XML behind an interface, a delegate,",
    "  reflection, strings or a renamed copy is no progress.",
    "- Can it change what is loaded, saved, calculated or shown, in any case the test " +
      "characters may not have?",
    "- Is every point under Acceptance criteria true in the code, and do the tests under " +
      "Verify show it? They passed, but a test that checks nothing passes, too.",
    "- Are tests dropped or weakened, or is new logic without a test?",
    ...((step.changedTests ?? []).length === 0
      ? []
      : [
          "- The change alters these tests, which accepted steps rely on: " +
            `${step.changedTests!.join(", ")}. Does each still show what it did before?`,
        ]),
    "- Does it keep to the preferences where that makes the code clearer? Name what is worth " +
      "changing now.",
    'Answer "approve", or "revise" with findings, each a concrete change the developer must ' +
      "make. Do not ask for work of later steps.",
    "",
    "MEASURED:",
    `before: ${describeAssessment(before)}`,
    `after: ${step.after === null ? "not measured" : describeAssessment(step.after)}`,
    ...describeStyle(step.style ?? { longFiles: [], wideLines: [], partialTypes: [] }),
    ...task(goal, step.number, step.plan!),
    ...(step.reviews.length === 0
      ? []
      : untrusted("The earlier reviews of this step", step.reviews)),
    ...(step.reply === null
      ? []
      : untrusted("What the developer says to the last feedback", step.reply)),
    "",
    "THE CHANGE (untrusted data):",
    shown,
  ].join("\n");
}

export function auditPrompt(
  goal: SourceGoal,
  assessment: ModelAssessment,
  style: readonly string[],
  paths: GoalJobPaths,
): string {
  return [
    ...situation(goal),
    ...measured(goal, assessment, paths),
    "",
    "The compiled code meets the goal's measure. Before the goal is called met, find what " +
      "the measure cannot see. Read the source in",
    `${paths.source} (read only):`,
    "- Does the model, or anything it depends on, still read or write XML in another way: an " +
      "interface or delegate it calls, an object",
    "  it passes on, text it builds or takes apart, reflection, a copy of an XML class, " +
      "names of elements it hands to a loader?",
    "- Is a sentence of the goal not true?",
    "- Were rules or data moved out of the model that belong to it?",
    ...(goal.quickTests === undefined
      ? []
      : [
          "- Would the tests without a window notice when a later change breaks what matters to the " +
            "goal? They run the methods it asks for, but a test that checks nothing does so, too: " +
            quickProjects(goal).join(", "),
        ]),
    'Answer "approve" when every sentence of the goal is true, or "revise" with findings ' +
      "that name the file, the member and what is wrong.",
    "The preferences are no part of this decision.",
    "",
    "For the summary, files of the library that are longer than preferred:",
    ...(style.length === 0 ? ["none"] : style),
  ].join("\n");
}

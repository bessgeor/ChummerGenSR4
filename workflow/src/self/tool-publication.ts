import { evolutionTrailer } from "../git/change-origin.js";
import type { BranchGit } from "../git/branch-git.js";
import type { ReviewOutput } from "../repair/review.js";
import type { ToolPlan } from "./tool-prompts.js";
import { shown } from "./self-publication.js";
import { recordName } from "./self-specs.js";

/** The branch of a tool: a proposal's, which the loop's merging refuses. */
export const toolBranch = (toolId: string): string => `loop-proposal/${toolId}`;

/** A finding as its tool's records keep it. */
export type KeptFinding = {
  readonly title: string;
  readonly problem: string;
  readonly extent: string;
  /** How its success is measured, in words. */
  readonly success: string;
};

export type ToolEvidence = {
  readonly toolId: string;
  readonly goal: string;
  /** With the others that name the same problem, if any. */
  readonly finding: KeptFinding & { readonly also?: readonly KeptFinding[] };
  readonly plan: ToolPlan;
  readonly summary: string;
  readonly reviews: readonly ReviewOutput[];
  readonly models: readonly { readonly step: string; readonly model: string | null }[];
  readonly files: readonly string[];
  readonly tests: readonly string[];
  /** What each revision of the open pull request was made for. */
  readonly revised?: readonly string[];
};

const effectTexts = {
  stricter: "stricter: less can pass",
  neutral: "neutral: the same can pass",
  more_forgiving: "more forgiving: something that failed before can pass",
} as const;

export function describeTool(evidence: ToolEvidence, names: readonly string[]): string {
  const { toolId, goal, finding, plan, reviews, models, tests } = evidence;
  const also = finding.also ?? [];
  const revised = reviews.length - 1;
  const rounds = revised === 1 ? "1 revision" : `${revised} revisions`;
  return [
    `<!-- parity-loop-tool: ${toolId} -->`,
    `**PROPOSAL, not merged by the loop. It is a part of the goal \`${goal}\`: the parity loop ` +
      "looked back on its work for that goal, found that it lacks something, and wrote this " +
      "change. It goes on with its other work meanwhile. Nobody edited the change by hand.**",
    "",
    "## What it found",
    "",
    shown([finding.title, "", finding.problem, "", finding.extent].join("\n"), names),
    ...(also.length === 0
      ? []
      : [
          "",
          "It is to answer these findings, too, which name the same problem:",
          ...also.flatMap(({ title, problem, extent }) => [
            "",
            shown([title, "", problem, "", extent].join("\n"), names),
          ]),
        ]),
    "",
    "## How its success is measured",
    "",
    ...[finding, ...also].flatMap((item) => [
      shown(also.length === 0 ? item.success : `${item.title}: ${item.success}`, names),
      "",
    ]),
    "The loop works the number out itself, over the work it does with this change. The finding " +
      "counts as solved only once the target is reached, not when this is merged." +
      (also.length === 0 ? "" : " Each finding is held against its own number."),
    "",
    "## Cause",
    "",
    shown(plan.cause, names),
    "",
    "## Change",
    "",
    shown(evidence.summary, names),
    ...(evidence.revised === undefined
      ? []
      : ["", "## Revisions by the loop", "", ...evidence.revised.map((what) => `- For ${what}.`)]),
    "",
    "## Effect on the code that judges the loop's work",
    "",
    `The loop says it is **${effectTexts[plan.effect ?? "more_forgiving"]}**. That is its own ` +
      "word, so check it against the diff.",
    "",
    "## Who did what",
    "",
    "| Step | Model |",
    "|---|---|",
    ...models.map(({ step, model }) => `| ${step} | ${model ?? "default"} |`),
    "",
    "## Verification",
    "",
    `- The new tests (${tests.map((path) => `\`${path}\``).join(", ")}) fail on the source as it ` +
      "was and pass with this change.",
    `- A reviewer approved it${revised === 0 ? "" : ` after ${rounds}`}.`,
    "- CI's job `proposal` checks the changed files and the new tests again, apart from the loop.",
    "",
    "## Before merging",
    "",
    "- The finding is real, and this is its cause.",
    ...(also.length === 0 ? [] : ["- The other findings really have the same cause."]),
    "- The change does not reach the target by changing what is measured or recorded.",
    "- The effect is what the loop says. A more forgiving check is for the repository owner.",
    "- After the merge, archive its OpenSpec change in a pull request of its own: " +
      `\`npx openspec archive ${recordName("proposal", toolId, plan.title)}\`.`,
    "",
    "The loop revises it when CI refuses it or a member of the repository comments. Close it with " +
      "a comment that says why, and the loop's next try is told.",
    "",
    `Tool \`${toolId}\`.`,
    "",
  ].join("\n");
}

/** Commits a revision's reviewed source, `tree`, on the commit `on` that the pull request shows. */
export function commitToolRevision(
  git: BranchGit,
  { toolId, plan, revised }: ToolEvidence,
  on: string,
  tree: string,
): string {
  const message = [
    `Revise: ${plan.title.trim()}`,
    "",
    `The loop's revision for ${revised!.at(-1)}.`,
    "",
    `Loop-Self: ${toolId}`,
    evolutionTrailer,
    "",
  ].join("\n");
  return git(["commit-tree", tree, "-p", on, "-F", "-"], { input: message }).trim();
}

/** Commits the reviewed source, `tree`, on the commit it was made from, as one commit. */
export function commitTool(
  git: BranchGit,
  { toolId, plan }: ToolEvidence,
  base: string,
  tree: string,
): string {
  const message = [
    plan.title.trim(),
    "",
    "The loop's proposal for what a retro of its work found.",
    "",
    `Loop-Self: ${toolId}`,
    evolutionTrailer,
    "",
  ].join("\n");
  return git(["commit-tree", tree, "-p", base, "-F", "-"], { input: message }).trim();
}

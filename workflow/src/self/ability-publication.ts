import { evolutionTrailer } from "../git/change-origin.js";
import type { BranchGit } from "../git/branch-git.js";
import type { MergeDependencies } from "../publication/merge-once-passed.js";
import type { PullRequest } from "../publication/pull-request-host.js";
import type { ReviewOutput } from "../repair/review.js";
import type { AbilityPlan } from "./ability-prompts.js";
import { openChange, shown } from "./self-publication.js";
import { recordName } from "./self-specs.js";

/** The branch of an ability: a proposal's, which the loop's merging refuses. */
export const abilityBranch = (abilityId: string) => `loop-proposal/${abilityId}`;

export type AbilityEvidence = {
  readonly abilityId: string;
  readonly plan: AbilityPlan;
  readonly summary: string;
  readonly reviews: readonly ReviewOutput[];
  readonly models: readonly { readonly step: string; readonly model: string | null }[];
  readonly files: readonly string[];
  readonly tests: readonly string[];
  /** The trial that ran on both real apps, as JSON. */
  readonly trial: string;
  /** The captures of the trial in which the two apps differ. */
  readonly differing: readonly string[];
  /** The planned items that the changed program counts as covered by the trial; absent in an older record. */
  readonly counted?: readonly string[];
  /** Whether window tests of the change ran on the loop's machine, too. */
  readonly ranWindowTests?: boolean;
  /** Those that still failed there. Their messages stay on the machine: they may hold the title of any window open on it. */
  readonly failedWindowTests?: readonly string[];
  /** What each revision of the open pull request was made for. */
  readonly revised?: readonly string[];
};

const shownItems = 40;

export function describeAbility(evidence: AbilityEvidence, names: readonly string[]): string {
  const { abilityId, plan, reviews, files, tests, differing } = evidence;
  const failedWindows = evidence.failedWindowTests ?? [];
  const revised = reviews.length - 1;
  const adjusted = files.filter((path) => /^(?:workflow|parity)\/tests\//.test(path) && !tests.includes(path));
  const items = [...plan.items.slice(0, shownItems).map((item) => `- ${item}`), ...(plan.items.length > shownItems ? [`- and ${plan.items.length - shownItems} more`] : [])];
  return [
    `<!-- parity-loop-ability: ${abilityId} -->`,
    "**PROPOSAL, not merged by the loop. The parity loop's coverage goal counts things no case of it could reach. It found the ability it lacks, wrote this change and goes on with its other work until somebody merges or closes this pull request. Nobody edited the change by hand.**",
    "", "## What it could not do", "", shown(plan.gap, names),
    "", "## Change", "", shown(evidence.summary, names),
    ...(evidence.revised === undefined ? [] : ["", "## Revisions by the loop", "", ...evidence.revised.map((what) => `- For ${what}.`)]),
    "", `## What cases should reach with it (${plan.items.length})`, "", shown(items.join("\n"), names),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...evidence.models.map(({ step, model }) => `| ${step} | ${model ?? "default"} |`),
    "", "## Verification", "",
    `- The new tests (${tests.map((path) => `\`${path}\``).join(", ")}) pass with this change and not without it.`,
    "- The changed capture tool ran the trial below on the original and the rebuilt app on a real desktop: every action succeeded, and the original app looked different after it. The unchanged tool does not pass the trial, which for a new kind of action says only that it does not know it.",
    ...(evidence.counted === undefined ? [] : [`- With the change, the coverage counts ${evidence.counted.length} of the items above as reached by that trial.`]),
    ...(evidence.ranWindowTests === true ? [failedWindows.length === 0 ? "- The window tests it adds passed on that desktop, too." : "- **Window tests it adds failed on that desktop**, as below. CI has to settle whether that is the change's fault or the desktop's, such as another window over the test's."] : []),
    differing.length === 0 ? "- Both apps looked the same in that trial." : `- In that trial the two apps differ in ${differing.map((name) => `\`${name}\``).join(", ")}: a real difference, or something the comparison has to settle.`,
    `- A reviewer approved it${revised === 0 ? "" : ` after ${revised} ${revised === 1 ? "revision" : "revisions"}`}.`,
    "- CI's job `proposal` checks the changed files and the new tests again, apart from the loop, and the known differences run with all of CI's other tests.",
    "", "## Trial", "", shown(evidence.trial, names),
    ...(failedWindows.length === 0 ? [] : ["", "## Window tests that failed on the loop's machine", "", shown(failedWindows.join("\n"), names)]),
    "", "## Before merging", "",
    "- The trial shows the ability, and not only what another action of it does.",
    "- It acts only on the app under test and leaves the desktop as it was.", "- An action that did nothing fails, and only what a matching comparison shows counts as covered.",
    "- No check lets more pass than before. That is the repository owner's decision.",
    adjusted.length === 0 ? "- It adjusts no existing test." : `- The adjusted tests say what they said, but for this ability: ${adjusted.map((path) => `\`${path}\``).join(", ")}.`,
    `- After the merge, archive its OpenSpec change in a pull request of its own: \`npx openspec archive ${recordName("ability", abilityId, plan.title)}\`.`,
    "", "The loop revises it when CI refuses it or a member of the repository comments. Closing it with a comment tells the loop why; its next try reads that.",
    "", `Ability \`${abilityId}\`.`, "",
  ].join("\n");
}

/** Commits an approved ability, `tree`, on the commit it was made from. */
export function commitAbility(git: BranchGit, { abilityId, plan }: AbilityEvidence, base: string, tree: string): string {
  return git(["commit-tree", tree, "-p", base, "-F", "-"], { input: `${plan.title.trim()}\n\nThe loop's proposal for an ability it lacks.\n\nLoop-Ability: ${abilityId}\n${evolutionTrailer}\n` }).trim();
}

/** Commits a revision on top of the commit the pull request shows. */
export function commitRevision(git: BranchGit, { abilityId, plan, revised }: AbilityEvidence, on: string, tree: string): string {
  return git(["commit-tree", tree, "-p", on, "-F", "-"], { input: `Revise: ${plan.title.trim()}\n\nThe loop's revision for ${revised!.at(-1)}.\n\nLoop-Ability: ${abilityId}\n${evolutionTrailer}\n` }).trim();
}

const titleOf = (evidence: AbilityEvidence) => `Loop proposal: ${evidence.plan.title.trim()}`;

/** Pushes the revision to the open pull request and describes it anew. */
export function pushRevision({ host }: MergeDependencies, evidence: AbilityEvidence, commit: string, pull: PullRequest, names: readonly string[]): void {
  if (pull.headCommit !== commit) host.push(commit, abilityBranch(evidence.abilityId));
  host.describe(pull.number, { title: titleOf(evidence), body: describeAbility(evidence, names) });
}

export function openAbility(dependencies: MergeDependencies, evidence: AbilityEvidence, commit: string, baseBranch: string, names: readonly string[]): PullRequest {
  return openChange(dependencies, { branch: abilityBranch(evidence.abilityId), title: titleOf(evidence), body: describeAbility(evidence, names) }, commit, baseBranch);
}

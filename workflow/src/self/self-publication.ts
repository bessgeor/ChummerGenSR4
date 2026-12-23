import type { BranchGit } from "../git/branch-git.js";
import { quoted } from "../publication/fix-evidence.js";
import { mergeOncePassed, NotMerged, type MergeDependencies } from "../publication/merge-once-passed.js";
import { privateText } from "../publication/private-text.js";
import type { PullRequest } from "../publication/pull-request-host.js";
import { withHead } from "../publication/own-branch.js";
import type { ReviewOutput } from "../repair/review.js";
import type { SelfPlan } from "./self-prompts.js";

export const selfBranch = (repairId: string) => `loop-self/${repairId}`;

export type SelfChange = {
  readonly repairId: string;
  readonly plan: SelfPlan;
  readonly summary: string;
  readonly reviews: readonly ReviewOutput[];
  readonly models: readonly { readonly step: string; readonly model: string | null }[];
  readonly files: readonly string[];
  readonly tests: readonly string[];
};

/** Text of a job for a public page: a text that may hold something private is left out whole. */
const shown = (text: string) => (text.split("\n").some((line) => privateText(line) !== null) ? "_Left out: it names something of the machine._" : quoted(text));

export function describeSelfChange(change: SelfChange): string {
  const revised = change.reviews.length - 1;
  return [
    `<!-- parity-loop-self: ${change.repairId} -->`,
    "**The parity loop stopped with a failure of its own code, repaired it, opened this pull request and merges it once CI passes. Nobody edited the change by hand.**",
    "", "## Cause", "", shown(change.plan.cause),
    "", "## Change", "", shown(change.summary),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...change.models.map(({ step, model }) => `| ${step} | ${model ?? "default"} |`),
    "", "## Verification", "",
    `- The new tests (${change.tests.map((path) => `\`${path}\``).join(", ")}) fail on the source as it was and pass with this change.`,
    `- A reviewer approved it${revised === 0 ? "" : ` after ${revised} ${revised === 1 ? "revision" : "revisions"}`}.`,
    "- CI runs the whole test suite. No test here needs a Windows desktop, so the loop's next run is the first real use.",
    "- The loop can change neither the checks that judge its work nor existing tests, CI, goals or this publishing.",
    "", `Repair \`${change.repairId}\`.`, "",
  ].join("\n");
}

/** Commits the reviewed source on the commit it was made from, as one commit. */
export function commitSelfChange(git: BranchGit, change: SelfChange, base: string, tip: string): string {
  const tree = git(["rev-parse", "--verify", `${tip}^{tree}`]).trim();
  return git(["commit-tree", tree, "-p", base, "-F", "-"], { input: `${change.plan.title.trim()}\n\nThe loop's repair of its own code.\n\nLoop-Self: ${change.repairId}\n` }).trim();
}

/** Pushes the commit as a branch of its own and opens its pull request. */
export function openSelfChange(dependencies: MergeDependencies, change: SelfChange, commit: string, baseBranch: string): PullRequest {
  const { host } = dependencies;
  const branch = selfBranch(change.repairId);
  if (host.fetch(branch) !== null) throw new NotMerged(`the branch ${branch} exists already`);
  host.push(commit, branch);
  return host.open({ branch, base: baseBranch, title: `Loop self-repair: ${change.plan.title.trim()}`, body: describeSelfChange(change) });
}

/** Merges the pull request once CI passed on exactly `commit`. */
export async function mergeSelfChange(dependencies: MergeDependencies, pullRequest: PullRequest, commit: string): Promise<void> {
  await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, commit));
}

const loopBranch = /^loop-(?:fix|tuning|cases|self)\//;

/** Whether CI still runs for a pull request of the loop, so that no other is opened. */
export function isAnotherInFlight({ host }: MergeDependencies): boolean {
  return host.list().some((item) => item.state === "OPEN" && loopBranch.test(item.branch) && host.gate(item.headCommit) === "pending");
}

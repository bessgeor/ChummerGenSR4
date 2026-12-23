import type { BranchGit } from "../git/branch-git.js";
import { quoted } from "../publication/fix-evidence.js";
import { isExpected, mergeOncePassed, NotMerged, StillWaiting, type MergeDependencies } from "../publication/merge-once-passed.js";
import { unpublishable } from "../publication/tuning-evidence.js";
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
const shown = (text: string, names: readonly string[]) => (text.split("\n").some((line) => unpublishable(line, names) !== null) ? "_Left out: it names something of the machine._" : quoted(text));

export function describeSelfChange(change: SelfChange, names: readonly string[]): string {
  const revised = change.reviews.length - 1;
  return [
    `<!-- parity-loop-self: ${change.repairId} -->`,
    "**The parity loop stopped with a failure of its own code, repaired it, opened this pull request and merges it once CI passes. Nobody edited the change by hand.**",
    "", "## Cause", "", shown(change.plan.cause, names),
    "", "## Change", "", shown(change.summary, names),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...change.models.map(({ step, model }) => `| ${step} | ${model ?? "default"} |`),
    "", "## Verification", "",
    `- The new tests (${change.tests.map((path) => `\`${path}\``).join(", ")}) fail on the source as it was and pass with this change.`,
    `- A reviewer approved it${revised === 0 ? "" : ` after ${revised} ${revised === 1 ? "revision" : "revisions"}`}.`,
    "- CI runs every test that reaches a changed file. None of them uses the Windows desktop or a model, so the loop's next run is the first real use.",
    "- The loop can change neither the checks that judge its work nor existing tests, CI, goals or this publishing.",
    "", `Repair \`${change.repairId}\`.`, "",
  ].join("\n");
}

/** Commits the reviewed source on the commit it was made from, as one commit. */
export function commitSelfChange(git: BranchGit, change: SelfChange, base: string, tip: string): string {
  const tree = git(["rev-parse", "--verify", `${tip}^{tree}`]).trim();
  return git(["commit-tree", tree, "-p", base, "-F", "-"], { input: `${change.plan.title.trim()}\n\nThe loop's repair of its own code.\n\nLoop-Self: ${change.repairId}\n` }).trim();
}

/** The pull request of an approved change: the one that is open, or a new one from a branch of its own that holds exactly `commit`. */
export function openSelfChange({ host }: MergeDependencies, change: SelfChange, commit: string, baseBranch: string, names: readonly string[]): PullRequest {
  const branch = selfBranch(change.repairId);
  const known = host.list().find((item) => item.branch === branch);
  if (known?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
  if (known !== undefined) return known;
  const pushed = host.fetch(branch);
  if (pushed !== null && pushed !== commit) throw new NotMerged(`the branch ${branch} holds something else than the repair`);
  if (pushed === null) host.push(commit, branch);
  return host.open({ branch, base: baseBranch, title: `Loop self-repair: ${change.plan.title.trim()}`, body: describeSelfChange(change, names) });
}

/** Merges the pull request once CI passed on exactly `commit`. */
export async function mergeSelfChange(dependencies: MergeDependencies, pullRequest: PullRequest, commit: string): Promise<void> {
  if (pullRequest.state === "MERGED") return;
  await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, commit));
}

const loopBranch = /^loop-(?:fix|tuning|cases|self)\//;

const inFlightPollMilliseconds = 30_000;
const inFlightPolls = 120;
const toleratedFailures = 5;

/** Waits while CI runs for another pull request of the loop, so that one is in flight at a time. */
export async function waitForOthers({ host, sleep, stopRequested }: MergeDependencies, own: string): Promise<void> {
  let failures = 0;
  for (let poll = 0; ; poll++) {
    try {
      if (!host.list().some((item) => item.state === "OPEN" && item.branch !== own && loopBranch.test(item.branch) && host.gate(item.headCommit) === "pending")) return;
      failures = 0;
    } catch (error) {
      if (!isExpected(error) || ++failures > toleratedFailures) throw error;
    }
    if (poll >= inFlightPolls || stopRequested()) throw new StillWaiting("another pull request of the loop waits for CI");
    await sleep(inFlightPollMilliseconds);
  }
}

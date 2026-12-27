import { evolutionTrailer } from "../git/change-origin.js";
import type { BranchGit } from "../git/branch-git.js";
import { quoted } from "../publication/fix-evidence.js";
import { isExpected, mergeOncePassed, NotMerged, StillWaiting, type MergeDependencies } from "../publication/merge-once-passed.js";
import { unpublishable } from "../publication/tuning-evidence.js";
import type { PullRequest, PullRequestHost } from "../publication/pull-request-host.js";
import { withHead } from "../publication/own-branch.js";
import type { ReviewOutput } from "../repair/review.js";
import { reachOf, type SelfPlan } from "./self-prompts.js";
import { recordName } from "./self-specs.js";

/** The branch of a repair, or of a proposal, which the loop's merging refuses. */
export const selfBranch = ({ repairId, plan }: Pick<SelfChange, "repairId" | "plan">) => `${reachOf(plan) === "proposal" ? "loop-proposal" : "loop-self"}/${repairId}`;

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
export const shown = (text: string, names: readonly string[]) => (text.split("\n").some((line) => unpublishable(line, names) !== null) ? "_Left out: it names something of the machine._" : quoted(text));

const effectTexts = {
  stricter: "stricter: less can pass", neutral: "neutral: the same can pass", more_forgiving: "more forgiving: something that failed before can pass",
} as const;

export function describeSelfChange(change: SelfChange, names: readonly string[]): string {
  const revised = change.reviews.length - 1;
  const { effect } = change.plan;
  const isProposal = reachOf(change.plan) === "proposal";
  return [
    `<!-- parity-loop-self: ${change.repairId} -->`,
    ...(isProposal ? [
      "**PROPOSAL, not merged by the loop. The parity loop stopped with a failure whose cause lies in the code that judges its own work. It wrote this change and does not merge it. It goes on once in spite of the failure, and waits for somebody to merge or close this pull request when it fails again. Nobody edited the change by hand.**",
      "", "## Effect on the check", "",
      `The loop says it is **${effectTexts[effect ?? "more_forgiving"]}**. That is its own word, so check it against the diff.`,
    ] : ["**The parity loop stopped with a failure of its own code, repaired it, opened this pull request and merges it once CI passes. Nobody edited the change by hand.**"]),
    "", "## Cause", "", shown(change.plan.cause, names),
    "", "## Change", "", shown(change.summary, names),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...change.models.map(({ step, model }) => `| ${step} | ${model ?? "default"} |`),
    "", "## Verification", "",
    `- The new tests (${change.tests.map((path) => `\`${path}\``).join(", ")}) fail on the source as it was and pass with this change.`,
    `- A reviewer approved it${revised === 0 ? "" : ` after ${revised} ${revised === 1 ? "revision" : "revisions"}`}.`,
    ...(isProposal ? [
      "- CI's job `proposal` checks the changed files and the new tests again, apart from the loop. The known differences (`KnownDifferencesTests.cs`, `known-differences.test.ts`) run with all of CI's other tests, and a proposal cannot change them.",
      "", "## Before merging", "",
      "- The failure really happened, and this is its cause.", "- CI passed, with the known differences.",
      "- The effect is what the loop says. A more forgiving check is the repository owner's decision.",
      `- After the merge, archive its OpenSpec change in a pull request of its own: \`npx openspec archive ${recordName("proposal", change.repairId, change.plan.title)}\`.`,
    ] : [
      "- CI runs every test that reaches a changed file. None of them uses the Windows desktop or a model, so the loop's next run is the first real use.",
      "- The loop can change neither the checks that judge its work nor existing tests, CI, goals or this publishing.",
    ]),
    "", `Repair \`${change.repairId}\`.`, "",
  ].join("\n");
}

/** Commits the reviewed source, `tree`, on the commit it was made from, as one commit. */
export function commitSelfChange(git: BranchGit, change: SelfChange, base: string, tree: string): string {
  return git(["commit-tree", tree, "-p", base, "-F", "-"], { input: `${change.plan.title.trim()}\n\n${reachOf(change.plan) === "proposal" ? "The loop's proposal for the code that judges it." : "The loop's repair of its own code."}\n\nLoop-Self: ${change.repairId}\n${evolutionTrailer}\n` }).trim();
}

/** The pull request of an approved change: the one that is open, or a new one from a branch of its own that holds exactly `commit`. */
export function openChange({ host }: Pick<MergeDependencies, "host">, { branch, title, body }: { readonly branch: string; readonly title: string; readonly body: string }, commit: string, baseBranch: string): PullRequest {
  const known = host.list().find((item) => item.branch === branch);
  if (known?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
  if (known !== undefined) return known;
  const pushed = host.fetch(branch);
  if (pushed !== null && pushed !== commit) throw new NotMerged(`the branch ${branch} holds something else than the reviewed change`);
  if (pushed === null) host.push(commit, branch);
  return host.open({ branch, base: baseBranch, title, body });
}

export function openSelfChange(dependencies: MergeDependencies, change: SelfChange, commit: string, baseBranch: string, names: readonly string[]): PullRequest {
  const title = `${reachOf(change.plan) === "proposal" ? "Loop proposal" : "Loop self-repair"}: ${change.plan.title.trim()}`;
  return openChange(dependencies, { branch: selfBranch(change), title, body: describeSelfChange(change, names) }, commit, baseBranch);
}

type Proposal = { readonly outcome: string; readonly reason: string | null; readonly pullRequest: string | null; readonly endedUtc: string | null };

/** Records what became of the proposals; returns those that still wait for a review. */
export function settleProposals<T extends Proposal>(host: PullRequestHost, history: readonly T[], now: () => Date, record: (item: T) => void): readonly T[] {
  const proposed = history.filter((item) => item.outcome === "proposed");
  if (proposed.length === 0) return [];
  const pulls = host.list();
  return proposed.filter((item) => {
    const pull = pulls.find((other) => other.url === item.pullRequest);
    if (pull?.state === "OPEN") return true;
    const remark = pull === undefined || pull.state === "MERGED" ? undefined : host.remarks(pull.number).at(-1)?.body;
    const reason = `its proposal was closed without a merge${remark === undefined ? "" : `: ${remark}`}`;
    record({ ...item, endedUtc: now().toISOString(), ...(pull?.state === "MERGED" ? { outcome: "merged" } : { outcome: "not_merged", reason }) });
    return false;
  });
}

/** Merges the pull request once CI passed on exactly `commit`. */
export async function mergeSelfChange(dependencies: MergeDependencies, pullRequest: PullRequest, commit: string): Promise<void> {
  if (pullRequest.state === "MERGED") return;
  await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, commit));
}

const loopBranch = /^loop-(?:fix|tuning|cases|goal|self|proposal)\//;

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

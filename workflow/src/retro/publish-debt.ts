import type { BranchGit } from "../git/branch-git.js";
import { evolutionTrailer } from "../git/change-origin.js";
import { SetupError } from "../host/setup-error.js";
import type { WorkflowPaths } from "../paths.js";
import { isExpected } from "../publication/merge-once-passed.js";
import { treeWith } from "../publication/own-branch.js";
import type { PullRequest, PullRequestHost } from "../publication/pull-request-host.js";
import { settleProposals } from "../self/self-publication.js";
import {
  changesFolder,
  debtBranch,
  debtFiles,
  debtItems,
  debtTitle,
  describeDebt,
  type DebtItem,
} from "./debt-change.js";
import { readDebts, writeDebt, type Debt } from "./debt-history.js";
import type { RetroDocument } from "./retro-schemas.js";

/** How many of these pull requests wait for a person at a time; the next one opens after that. */
export const mostOpen = 3;

export type DebtHost = {
  readonly paths: WorkflowPaths;
  /** The harness's own repository, where its debt belongs. */
  readonly git: BranchGit;
  readonly host: PullRequestHost;
  /** Names of the machine and its user, which nothing public may hold. */
  readonly names: readonly string[];
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

/** The default branch and its commit on GitHub. */
function defaultBranch(host: PullRequestHost): { readonly branch: string; readonly tip: string } {
  const branch = host.defaultBranch();
  const tip = host.fetch(branch);
  if (tip === null) throw new SetupError(`The default branch ${branch} is not on GitHub.`);
  return { branch, tip };
}

/** A decided debt with what a person took of it: an item's folder may be gone before the merge. */
function decided(debt: Debt, { git, host }: DebtHost): Debt {
  const folders =
    debt.outcome === "merged"
      ? git(["ls-tree", "-r", "--name-only", defaultBranch(host).tip, `${changesFolder}/`])
          .split("\n")
          .map((path) => path.split("/").at(-2) ?? "")
      : [];
  return {
    ...debt,
    items: debt.items.map((item) => ({
      ...item,
      // One that was built meanwhile lies in the archive, with the date before its name.
      approved: folders.some((folder) => folder.endsWith(item.change)),
    })),
  };
}

/** The retro's pull request: the one it has, or a new one from a branch with one commit. */
function pullRequestOf(
  { git, host, names }: DebtHost,
  retro: RetroDocument,
  items: readonly DebtItem[],
  withheld: number,
): PullRequest {
  const branch = debtBranch(retro.retroId);
  const known = host.list().find((pull) => pull.branch === branch);
  if (known !== undefined) return known;
  const { branch: base, tip } = defaultBranch(host);
  const title = debtTitle(retro, items);
  // A branch without a pull request is what is left of a try that was cut short.
  if (host.fetch(branch) === null) {
    const tree = treeWith(git, tip, debtFiles(retro, items));
    const about = "The harness found it in a retro of its own work; a person decides about it.";
    const message = `${title}\n\n${about}\n\n${evolutionTrailer}\n`;
    const commit = git(["commit-tree", tree, "-p", tip, "-F", "-"], { input: message }).trim();
    host.push(commit, branch);
  }
  return host.open({ branch, base, title, body: describeDebt(retro, items, withheld, names) });
}

function publish(host: DebtHost, retro: RetroDocument): Debt {
  const { items, withheld } = debtItems(retro, host.names);
  const debt = {
    schemaVersion: 1 as const,
    retroId: retro.retroId,
    items: items.map(({ title, change }) => ({ title, change, approved: null })),
    withheld: [...withheld],
  };
  if (items.length === 0) {
    const reason = "every item holds something private";
    const endedUtc = host.now().toISOString();
    return { ...debt, outcome: "withheld", reason, pullRequest: null, endedUtc };
  }
  const { url } = pullRequestOf(host, retro, items, withheld.length);
  return { ...debt, outcome: "proposed", reason: null, pullRequest: url, endedUtc: null };
}

/**
 * Records what a person decided about the debt that waits for them, and opens the next pull request
 * when fewer than `mostOpen` wait. It never merges one. What GitHub refuses is tried again the next
 * time.
 */
export function publishDebt(host: DebtHost): void {
  const { paths, log, now } = host;
  try {
    const debts = readDebts(paths);
    const known = debts.flatMap(({ debt }) => (debt === null ? [] : [debt]));
    const waiting = settleProposals(host.host, known, now, (debt) => {
      const end = decided(debt, host);
      writeDebt(paths, end);
      const approved = end.items.filter((item) => item.approved === true).length;
      log(`Tooling debt of ${debt.retroId}: ${approved} of ${end.items.length} items approved.`);
    });
    const next = debts.find(({ debt }) => debt === null)?.retro;
    if (next === undefined || waiting.length >= mostOpen) return;
    const debt = publish(host, next);
    writeDebt(paths, debt);
    log(`Tooling debt of ${debt.retroId}: ${debt.pullRequest ?? `not published, ${debt.reason}`}.`);
  } catch (error) {
    if (!isExpected(error)) throw error;
    log(`Tooling debt could not be published or looked at: ${error.message}`);
  }
}

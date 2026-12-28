import { processBranchGit, type BranchGit } from "../git/branch-git.js";
import { Worktrees } from "../git/worktrees.js";
import {
  gitHubHost,
  processGh,
  type Gh,
  type PullRequestHost,
} from "../publication/pull-request-host.js";
import {
  bringsProgram,
  newPackages,
  programDiffers,
  restoreSetAside,
  updateBlocker,
  updateCheckout,
} from "./checkout-update.js";
import type { CheckoutDependencies } from "./self-repair.js";

/** The repository the program lies in, and what a change of the program needs of it. */
export type ProgramRepository = CheckoutDependencies & {
  readonly repositoryRoot: string;
  readonly git: BranchGit;
  readonly worktrees: Worktrees;
  readonly host: PullRequestHost;
  /** The package files that a commit changes, so that its program needs an install. */
  readonly newPackages: (commit: string) => readonly string[];
};

/**
 * The repository in `folder`, the harness's root: the loop's repairs, proposals and abilities are
 * made from its default branch, published there and taken into its checkout, whatever project the
 * loop works on. `backup` is where an update sets case files aside.
 */
export function programRepository(
  folder: string,
  backup: string,
  gh: Gh = processGh(folder),
): ProgramRepository {
  const git = processBranchGit(folder);
  return {
    repositoryRoot: folder,
    git,
    worktrees: new Worktrees(git, folder),
    host: gitHubHost(git, gh),
    update: (commit, branch) => updateCheckout(git, folder, commit, branch, backup),
    blocker: (commit, branch) => updateBlocker(git, folder, commit, branch),
    programDiffers: (commit) => programDiffers(git, folder, commit),
    bringsProgram: (commit) => bringsProgram(git, commit),
    newPackages: (commit) => newPackages(git, commit),
  };
}

/** Puts back what an update of the program that was killed left aside. */
export function restoreProgram(folder: string, backup: string): void {
  restoreSetAside(processBranchGit(folder), folder, backup);
}

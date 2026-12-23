import { join } from "node:path";
import type { BranchGit } from "../git/branch-git.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { isAncestor, NotMerged, StillWaiting, type MergeDependencies } from "./merge-once-passed.js";
import type { PullRequest } from "./pull-request-host.js";

/** How often, and how many times, GitHub is asked for a pull request's new head after a push. */
const headPollMilliseconds = 3_000;
const headPolls = 20;

/** The tree of `commit` with files written, or removed where the text is null. */
export function treeWith(git: BranchGit, commit: string, files: Iterable<readonly [string, string | null]>): string {
  const folder = createScratchFolder("loop-publication-");
  try {
    const env = { GIT_INDEX_FILE: join(folder.path, "index") };
    git(["read-tree", commit], { env });
    for (const [path, text] of files) {
      if (text === null) {
        // Mode 0 removes the entry without looking at the working tree.
        git(["update-index", "--index-info"], { env, input: `0 ${"0".repeat(40)}\t${path}\n` });
        continue;
      }
      const blob = git(["hash-object", "-w", "--stdin"], { input: text }).trim();
      git(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`], { env });
    }
    return git(["write-tree"], { env }).trim();
  } finally {
    folder.remove();
  }
}

/** A change the loop commits itself on the default branch and pushes as a branch of its own. */
export type OwnChange = {
  readonly branch: string;
  /** What the branch holds, for messages. */
  readonly what: string;
  /** Where the loop's last commit of it is kept: what its branch may hold. The files here can have changed since. */
  readonly reference: string;
  /** Commits the change on `parents`, the last of which is the default branch. */
  readonly commit: (parents: readonly string[]) => string;
  /** Whether what was pushed is no longer what would be committed on the default branch. */
  readonly isOutdated: (pushed: string) => boolean;
};

function isOwn(git: BranchGit, reference: string, pushed: string): boolean {
  return git(["for-each-ref", "--format=%(objectname)", reference]).trim().length > 0 && isAncestor(git, pushed, reference);
}

/**
 * The commit of the change's branch, pushed when there is none, or on top of it when it is outdated or the default branch
 * moved after CI refused it. A branch that holds what the loop did not commit is refused.
 */
export function pushedBranch({ git, host }: MergeDependencies & { readonly git: BranchGit }, change: OwnChange, base: string): { readonly commit: string; readonly updated: boolean } {
  const pushed = host.fetch(change.branch);
  if (pushed !== null) {
    if (!isOwn(git, change.reference, pushed)) throw new NotMerged(`the branch ${change.branch} holds something else than ${change.what}`);
    if (!change.isOutdated(pushed) && (isAncestor(git, base, pushed) || host.gate(pushed) !== "failed")) return { commit: pushed, updated: false };
  }
  const commit = change.commit(pushed === null ? [base] : [pushed, base]);
  git(["update-ref", change.reference, commit]);
  host.push(commit, change.branch);
  return { commit, updated: true };
}

/** Waits until GitHub shows the pushed commit as the pull request's head. */
export async function withHead(dependencies: MergeDependencies, pullRequest: PullRequest, commit: string): Promise<PullRequest> {
  let current = pullRequest;
  for (let polls = 0; current.headCommit !== commit; polls++) {
    if (polls >= headPolls) throw new StillWaiting("GitHub does not show its new commit yet");
    await dependencies.sleep(headPollMilliseconds);
    current = dependencies.host.view(pullRequest.number);
  }
  return current;
}

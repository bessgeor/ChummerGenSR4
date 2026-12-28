import { z } from "zod";
import type { BranchGit } from "../git/branch-git.js";
import { evolutionTrailer } from "../git/change-origin.js";
import { SetupError } from "../host/setup-error.js";
import {
  isAncestor,
  isExpected,
  mergeOncePassed,
  NotMerged,
  type MergeDependencies,
} from "./merge-once-passed.js";
import { pushedBranch, treeWith, withHead } from "./own-branch.js";
import type { PullRequestHost } from "./pull-request-host.js";

/** Where a project says which commit of the harness its CI fetches. */
export const programVersionPath = "workflow/harness-version.json";

const VersionSchema = z.strictObject({
  /** The harness's repository on GitHub, `owner/name`. */
  repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
});

export type VersionPublicationDependencies = MergeDependencies & {
  readonly git: BranchGit;
  /** The harness's own repository, or null while it is the project's. */
  readonly program: { readonly git: BranchGit; readonly host: PullRequestHost } | null;
  readonly log: (line: string) => void;
};

/** The project's version file on `base`, or null when it has none. */
function versionAt(git: BranchGit, base: string): z.infer<typeof VersionSchema> | null {
  if (git(["ls-tree", base, "--", programVersionPath]).trim().length === 0) return null;
  const text = git(["cat-file", "blob", `${base}:${programVersionPath}`]);
  return VersionSchema.parse(JSON.parse(text));
}

function fetched(host: PullRequestHost): string {
  const branch = host.defaultBranch();
  const commit = host.fetch(branch);
  if (commit === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
  return commit;
}

/**
 * Has the project's CI fetch the program that runs here: without it, CI would judge what the loop
 * publishes by an older harness. The commit is the newest of the harness's default branch that this
 * checkout holds, and never an older one than the project names. It gets a pull request of its own,
 * merged once CI's `gate` passed with that harness. What fails is logged and tried again the next
 * time; only an interruption is an error.
 */
export async function publishProgramVersion(
  dependencies: VersionPublicationDependencies,
): Promise<void> {
  const { git, host, program, log } = dependencies;
  if (program === null) return;
  try {
    const base = fetched(host);
    const named = versionAt(git, base);
    if (named === null) return;
    const commit = program.git(["merge-base", "HEAD", fetched(program.host)]).trim();
    if (isAncestor(program.git, commit, named.commit)) return;
    if (!isAncestor(program.git, named.commit, commit))
      throw new NotMerged(`the project names ${named.commit}, which this harness does not hold`);

    const branch = `loop-program/${commit.slice(0, 12)}`;
    const title = `Check with the harness at ${commit.slice(0, 12)}`;
    const text = `${JSON.stringify({ ...named, commit }, null, 2)}\n`;
    const existing = host.list().find((item) => item.branch === branch);
    if (existing !== undefined && existing.state !== "OPEN")
      throw new NotMerged(`${existing.url} was closed, or merged and undone`);
    await dependencies.sleep(0);
    const pushed = pushedBranch(
      dependencies,
      {
        branch,
        what: "the harness's version",
        reference: `refs/${branch}`,
        commit: (parents) => {
          const tree = treeWith(git, parents.at(-1)!, [[programVersionPath, text]]);
          const onto = parents.flatMap((parent) => ["-p", parent]);
          const input = `${title}\n\n${evolutionTrailer}\n`;
          return git(["commit-tree", tree, ...onto, "-F", "-"], { input }).trim();
        },
        isOutdated: () => false,
      },
      base,
    );
    const compared = `https://github.com/${named.repository}/compare/${named.commit}...${commit}`;
    const body = [
      "**The parity loop runs this version of the harness, opened this pull request and merges it once CI passes.**",
      "",
      "CI fetches the harness at the commit in this file, so from here on it checks with the program the loop runs.",
      "",
      `[What changed in the harness](${compared})`,
      "",
    ].join("\n");
    const pullRequest =
      existing ?? host.open({ branch, base: host.defaultBranch(), title, body });
    log(`Harness ${commit.slice(0, 12)}: ${pullRequest.url} is open; waiting for CI.`);
    await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, pushed.commit));
    log(`Harness ${commit.slice(0, 12)}: the project's CI uses it now.`);
  } catch (error) {
    if (!(error instanceof NotMerged || isExpected(error))) throw error;
    log(`The project's CI does NOT use this harness yet: ${error.message}`);
  }
}

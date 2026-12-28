import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { BranchGit } from "../git/branch-git.js";
import type { Worktrees } from "../git/worktrees.js";
import { SetupError } from "../host/setup-error.js";
import type { GsdPath } from "./gsd-path.js";
import { PhaseDriver } from "./phase-driver.js";
import { engineRecords } from "./proofs.js";

export type ProjectDependencies = {
  readonly engine: Pick<GsdPath, "run" | "variables" | "skill">;
  /** The git of the repository that the goal is worked on in. */
  readonly git: BranchGit;
  readonly worktrees: Worktrees;
};

const stateFile = (project: string) => join(project, engineRecords, "STATE.md");

/** Whether GSD Path's records are there and tied to their branch, which ends their start. */
const hasStarted = (project: string) =>
  existsSync(stateFile(project)) &&
  !/^branch: null\b/m.test(readFileSync(stateFile(project), "utf8"));

/** The first branch of GSD Path's form that neither the repository nor its origin has. */
function freeBranch(git: BranchGit): string {
  const known = git(["for-each-ref", "--format=%(refname)", "refs/heads/gsd-path/"]);
  const published = git(["ls-remote", "origin", "refs/heads/gsd-path/*"]);
  const taken = new Set(`${known}\n${published}`.match(/gsd-path\/M\d+/g));
  for (let number = 1; ; number++) {
    const branch = `gsd-path/M${String(number).padStart(3, "0")}`;
    if (!taken.has(branch)) return branch;
  }
}

/**
 * The folder that GSD Path works on a goal in: a worktree of the repository at `folder`, which is
 * made from the default branch of origin when it is not there. One that has started is left as it
 * is, since it holds the goal's records; one whose start was interrupted holds nothing yet and is
 * made again.
 */
export async function openProject(
  { engine, git, worktrees }: ProjectDependencies,
  folder: string,
  signal: AbortSignal,
): Promise<string> {
  if (hasStarted(folder)) return folder;
  if (existsSync(folder)) {
    const { branch } = worktrees.state(folder);
    const own = branch?.startsWith("gsd-path/") ? branch : null;
    if (own !== null && git(["rev-list", "-1", own, "--not", "--remotes=origin"]).trim() !== "")
      throw new SetupError(`${folder} lost its ${engineRecords}, but its branch ${own} has work.`);
    worktrees.remove(folder);
    if (own !== null) git(["branch", "--quiet", "-D", own]);
  }
  git(["fetch", "--quiet", "origin"]);
  git(["remote", "set-head", "origin", "--auto"]);
  const head = git(["symbolic-ref", "refs/remotes/origin/HEAD"]).trim();
  const defaultBranch = head.slice("refs/remotes/origin/".length);
  if (git(["ls-tree", "--name-only", head, "--", engineRecords]).trim() !== "")
    throw new SetupError(
      `${defaultBranch} holds ${engineRecords} already, so ${basename(folder)} cannot start in it.`,
    );
  const branch = freeBranch(git);
  git(["worktree", "add", "--quiet", "-b", branch, folder, head]);
  await new PhaseDriver(engine, folder).begin(branch, defaultBranch, signal);
  return folder;
}

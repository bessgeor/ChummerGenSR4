import { join } from "node:path";
import { processBranchGit } from "../git/branch-git.js";
import { Worktrees } from "../git/worktrees.js";
import { isOwnProject } from "../project-root.js";

/**
 * Gives `use` a source tree that holds the project's app, for the trial of an ability made in
 * `tree`. That tree holds the app itself while the harness lies in the project's repository. Else
 * the app comes from the project's checked-out commit, in a worktree in `folder` that is removed
 * afterwards. No ability changes the app.
 */
export async function withAppSource<T>(
  project: string,
  tree: string,
  folder: string,
  use: (source: string) => Promise<T>,
): Promise<T> {
  if (isOwnProject(project)) return use(tree);
  const worktrees = new Worktrees(processBranchGit(project), project);
  const source = join(folder, "app-source");
  // One that a killed run left.
  worktrees.remove(source);
  worktrees.addDetached(source, "HEAD");
  try {
    return await use(source);
  } finally {
    worktrees.remove(source);
  }
}

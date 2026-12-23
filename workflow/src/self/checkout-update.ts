import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { readAttempts } from "../discovery/attempts.js";
import { readRegistry, registryPaths } from "../discovery/registry.js";
import type { BranchGit } from "../git/branch-git.js";
import { SetupError } from "../host/setup-error.js";
import { caseFilePaths, casesAt } from "../publication/case-files.js";

/** The packages: a change of them needs an install, which cannot replace files the running program uses. */
const packages = ["package.json", "package-lock.json", "workflow/package.json"];

/** Whether the commit brings a change of the program or its tools that the checkout's branch lacks. */
export function bringsProgram(git: BranchGit, commit: string): boolean {
  return git(["diff", "--name-only", `HEAD...${commit}`, "--", "workflow/src/", "parity/src/", "contracts/"]).trim().length > 0;
}

/**
 * Merges `commit` of the default branch into the branch the checkout is on. Uncommitted edits stay: git refuses a merge
 * that would touch them. The three files the discoveries write are the exception, since every pull request of cases
 * changes them: they are set aside and put back as they were, which loses nothing when they hold all of the commit's cases.
 */
export function updateCheckout(git: BranchGit, repositoryRoot: string, commit: string, defaultBranch: string, backup: string): void {
  // The checkout has the line endings of the person's own settings.
  const own = (args: readonly string[]) => git(args, { cwd: repositoryRoot, worktree: repositoryRoot, userSettings: true });
  const incoming = git(["diff", "--name-only", `HEAD...${commit}`]).split("\n").filter((path) => path.length > 0);
  const install = incoming.filter((path) => packages.includes(path));
  if (install.length > 0) throw new SetupError(`${defaultBranch} changes ${install.join(", ")}: stop the loop, merge ${defaultBranch} and run npm ci.`);
  if (git(["diff", "--cached", "--name-only"], { worktree: repositoryRoot, userSettings: true }).trim().length > 0) {
    throw new SetupError(`${repositoryRoot} has staged changes; commit or unstage them and merge ${defaultBranch}.`);
  }
  const cases = Object.values(caseFilePaths);
  const edited = own(["diff", "--name-only", "--", ...cases]).split("\n").filter((path) => path.length > 0);
  const aside = incoming.some((path) => cases.includes(path as never)) ? edited : [];
  if (aside.length > 0) {
    const paths = registryPaths(repositoryRoot);
    const registry = readRegistry(paths);
    if (registry === null) throw new SetupError("The discovered cases were removed from the working tree.");
    readAttempts(paths.attempts);
    const here = new Set(registry.entries.map((entry) => entry.case));
    const lacking = casesAt(git, commit, registry).registry.entries.filter((entry) => !here.has(entry.case));
    if (lacking.length > 0) throw new SetupError(`${defaultBranch} holds cases this folder lacks (${lacking.map((entry) => entry.case).join(", ")}); merge it by hand.`);
  }
  const copies = aside.map((path) => ({ path: join(repositoryRoot, path), bytes: readFileSync(join(repositoryRoot, path)) }));
  mkdirSync(backup, { recursive: true });
  for (const copy of copies) writeFileSync(join(backup, basename(copy.path)), copy.bytes);
  try {
    if (aside.length > 0) own(["checkout", "--", ...aside]);
    own(["merge", "--no-edit", "-m", `Merge ${defaultBranch} for the loop's own repair`, commit]);
  } catch (error) {
    const gitFolder = own(["rev-parse", "--absolute-git-dir"]).trim();
    if (existsSync(join(gitFolder, "MERGE_HEAD"))) own(["merge", "--abort"]);
    throw error instanceof SetupError ? error : new SetupError(`${defaultBranch} could not be merged into the loop's branch: ${(error as Error).message}`);
  } finally {
    for (const copy of copies) writeFileSync(copy.path, copy.bytes);
  }
}

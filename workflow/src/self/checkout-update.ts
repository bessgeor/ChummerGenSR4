import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { canonicalJson } from "../diagnosis/context.js";
import { readAttempts } from "../discovery/attempts.js";
import type { AttemptsDocument } from "../discovery/attempts-document.js";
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

/** The package files that the commit changes: the packages installed here are then not those of its program. */
export function newPackages(git: BranchGit, commit: string): string[] {
  return names(git(["diff", "--name-only", `HEAD...${commit}`])).filter((path) => packages.includes(path));
}

type Own = (args: readonly string[]) => string;

/** Git as the person has set it up, with their line endings, but without their hooks, stashes and signing. */
const ownGit = (git: BranchGit, folder: string): Own => (args) => git(["-c", "core.hooksPath=/dev/null", ...args], { cwd: folder, worktree: folder, userSettings: true });

const names = (output: string) => output.split("\n").filter((path) => path.length > 0);
const isMerging = (own: Own) => existsSync(join(own(["rev-parse", "--absolute-git-dir"]).trim(), "MERGE_HEAD"));
const cases = Object.values(caseFilePaths) as readonly string[];

/** Why the checkout cannot take `commit`, or null; asked before a repair is paid for. */
export function updateBlocker(git: BranchGit, folder: string, commit: string, defaultBranch: string): string | null {
  const own = ownGit(git, folder);
  if (isMerging(own)) return "a merge is unfinished in the loop's folder; finish it";
  if (names(own(["diff", "--cached", "--name-only"])).length > 0) return `the loop's folder has staged changes; commit or unstage them and merge ${defaultBranch}`;
  const install = newPackages(git, commit);
  return install.length === 0 ? null : `${defaultBranch} changes ${install.join(", ")}: stop the loop, merge ${defaultBranch} and run npm ci`;
}

/** The files of the program that are not here as `commit` has them: a failure here then says nothing about the code there. */
export function programDiffers(git: BranchGit, folder: string, commit: string): string[] {
  const own = ownGit(git, folder);
  const program = ["workflow/src", "parity/src", "contracts"];
  return [...names(own(["diff", "--name-only", commit, "--", ...program])), ...names(own(["ls-files", "--others", "--exclude-standard", "--", ...program]))];
}

/** The commits an update goes between, beside the files it set aside. */
const headsFile = "heads.txt";

const attemptsIn = (document: AttemptsDocument) => Object.entries(document.sources).flatMap(([source, targets]) => Object.entries(targets).flatMap(([target, attempts]) => attempts.map((attempt) => canonicalJson([source, target, attempt]))));

/** Puts back case files that a process killed during an update left aside; a setup error when the branch moved since. */
export function restoreSetAside(git: BranchGit, folder: string, backup: string): void {
  if (!existsSync(backup)) return;
  const own = ownGit(git, folder);
  const heads = existsSync(join(backup, headsFile)) ? names(readFileSync(join(backup, headsFile), "utf8")) : [];
  const head = own(["rev-parse", "HEAD"]).trim();
  // The update left the branch where it was, at the commit, or at a merge of both: elsewhere somebody went on since.
  const parents = names(own(["rev-parse", "HEAD^@"]));
  if (!heads.includes(head) && !(parents.length === 2 && parents.every((parent) => heads.includes(parent)))) {
    throw new SetupError(`${backup} holds case files of an interrupted update, and the branch moved since; compare them with parity/ and remove the folder.`);
  }
  for (const path of cases) {
    const copy = join(backup, basename(path));
    if (existsSync(copy) && names(own(["diff", "--name-only", "--", path])).length === 0) copyFileSync(copy, join(folder, path));
  }
  rmSync(backup, { recursive: true, force: true });
}

/**
 * Merges `commit` of the default branch into the branch the checkout is on. Uncommitted edits stay: git refuses a merge
 * that would touch them. The three files the discoveries write are the exception, since every pull request of cases
 * changes them: they are set aside and put back as they were, which loses nothing when they hold all of the commit's cases.
 */
export function updateCheckout(git: BranchGit, folder: string, commit: string, defaultBranch: string, backup: string): void {
  const own = ownGit(git, folder);
  const blocker = updateBlocker(git, folder, commit, defaultBranch);
  if (blocker !== null) throw new SetupError(blocker);
  const incoming = names(git(["diff", "--name-only", `HEAD...${commit}`]));
  const aside = incoming.some((path) => cases.includes(path)) ? names(own(["diff", "--name-only", "--", ...cases])) : [];
  if (aside.length > 0) {
    const registry = readRegistry(registryPaths(folder));
    if (registry === null) throw new SetupError("The discovered cases were removed from the working tree.");
    const here = new Set(registry.entries.map((entry) => entry.case));
    const lacking = casesAt(git, commit, registry).registry.entries.filter((entry) => !here.has(entry.case));
    if (lacking.length > 0) throw new SetupError(`${defaultBranch} holds cases this folder lacks (${lacking.map((entry) => entry.case).join(", ")}); merge it by hand.`);
    const known = new Set(attemptsIn(readAttempts(registryPaths(folder).attempts)));
    if (attemptsIn(casesAt(git, commit, registry).attempts).some((attempt) => !known.has(attempt))) throw new SetupError(`${defaultBranch} holds attempts this folder lacks; merge it by hand.`);
    mkdirSync(backup, { recursive: true });
    for (const path of aside) copyFileSync(join(folder, path), join(backup, basename(path)));
    writeFileSync(join(backup, headsFile), `${own(["rev-parse", "HEAD"]).trim()}\n${commit}\n`);
  }
  try {
    if (aside.length > 0) own(["checkout", "--", ...aside]);
    own(["merge", "--no-edit", "--no-autostash", "--no-gpg-sign", "--no-verify", "--no-squash", "--ff", "-m", `Merge ${defaultBranch} for the loop's own repair`, commit]);
  } catch (error) {
    if (isMerging(own)) own(["merge", "--abort"]);
    throw error instanceof SetupError ? error : new SetupError(`${defaultBranch} could not be merged into the loop's branch: ${(error as Error).message}`);
  } finally {
    for (const path of aside) copyFileSync(join(backup, basename(path)), join(folder, path));
    rmSync(backup, { recursive: true, force: true });
  }
}

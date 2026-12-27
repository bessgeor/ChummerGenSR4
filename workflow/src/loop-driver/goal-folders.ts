// A goal that is worked on beside the loop has a clone of the repository of its own, with its own
// program, output and loops. The clones lie side by side in a folder next to the loop's.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import type { BranchGit } from "../git/branch-git.js";
import type { SourceGoal } from "../goal/goal-file.js";
import { goalsReady } from "../goal/goals-here.js";
import { isRecorded, readGoals } from "../goal/met-goal.js";
import { SetupError } from "../host/setup-error.js";
import type { WorkflowPaths } from "../paths.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { loopPaths, readLoopDocument, type LoopDocument } from "./loop-document.js";

export function goalFoldersRoot(repositoryRoot: string): string {
  return join(dirname(repositoryRoot), `${basename(repositoryRoot)}-goals`);
}

export const goalFolder = (repositoryRoot: string, goal: string) =>
  join(goalFoldersRoot(repositoryRoot), goal);

const ClaimSchema = z.strictObject({ goal: z.string().min(1), claimedUtc: z.string() });

const claimPath = (repositoryRoot: string, goal: string) =>
  join(goalFoldersRoot(repositoryRoot), `${goal}.json`);

/** Whether the goal is worked on in a folder of its own, now or once more; the loop leaves it alone. */
export const isClaimed = (repositoryRoot: string, goal: string) =>
  existsSync(claimPath(repositoryRoot, goal));

export function claim(repositoryRoot: string, goal: string, now: Date): void {
  const document = ClaimSchema.parse({ goal, claimedUtc: now.toISOString() });
  writeDocument(claimPath(repositoryRoot, goal), document);
}

export function unclaim(repositoryRoot: string, goal: string): void {
  rmSync(claimPath(repositoryRoot, goal), { force: true });
}

/** The newest loop of a folder, or null. */
export function newestLoop(folder: string): LoopDocument | null {
  const paths = loopPaths(folder);
  if (!existsSync(paths.root)) return null;
  const loops = readdirSync(paths.root)
    .filter((name) => name.startsWith("loop-") && existsSync(paths.document(name)))
    .map((name) => readLoopDocument(paths.document(name)));
  return loops.sort((left, right) => (left.startedUtc < right.startedUtc ? 1 : -1))[0] ?? null;
}

/** Whether the work in the goal's folder came to its end: it was met, or got no further. */
export function hasEnded(repositoryRoot: string, goal: string): boolean {
  return newestLoop(goalFolder(repositoryRoot, goal))?.status === "converged";
}

/** Whether steps toward the one goal cannot touch a file that steps toward the other may. */
export function areApart(
  left: Pick<SourceGoal, "areas">,
  right: Pick<SourceGoal, "areas">,
): boolean {
  return !left.areas.some((one) =>
    right.areas.some((other) => one.startsWith(other) || other.startsWith(one)),
  );
}

type Paths = Pick<WorkflowPaths, "repositoryRoot" | "workflowFolder">;

/** The unfinished goals that have folders of their own. */
function elsewhere({ repositoryRoot }: Paths): SourceGoal[] {
  return [...readGoals(repositoryRoot).values()].filter(
    (goal): goal is SourceGoal =>
      goal.step === "develop" &&
      isClaimed(repositoryRoot, goal.name) &&
      !isRecorded(repositoryRoot, goal) &&
      !hasEnded(repositoryRoot, goal.name),
  );
}

/** The ready goals that the loop itself may take: none that has a folder, or shares files with one that has. */
export function goalsForLoop(paths: Paths): string[] {
  const goals = readGoals(paths.repositoryRoot);
  const others = elsewhere(paths);
  return goalsReady(paths).filter((name) => {
    const goal = goals.get(name)!;
    if (isClaimed(paths.repositoryRoot, name)) return false;
    return goal.step === "discover" || others.every((other) => areApart(goal, other));
  });
}

/**
 * The goals to work on beside the loop, which works on `current`: those that have a folder already,
 * and then every ready goal whose files no goal before it may touch. A goal that has to find cases
 * is the loop's own, since all cases are in one registry.
 */
export function goalsBeside(paths: Paths, current: string | null): string[] {
  const goals = readGoals(paths.repositoryRoot);
  const own = current === null ? undefined : goals.get(current);
  const taken = elsewhere(paths);
  const beside = taken.map((goal) => goal.name);
  if (own?.step === "develop") taken.push(own);
  for (const name of goalsReady(paths)) {
    const goal = goals.get(name)!;
    if (name === current || goal.step !== "develop" || isClaimed(paths.repositoryRoot, name)) {
      continue;
    }
    // Its clone knows only what the repository says of the goal before it.
    const after = goal.after === undefined ? undefined : goals.get(goal.after);
    const isPublished = after === undefined || isRecorded(paths.repositoryRoot, after);
    if (isPublished && taken.every((other) => areApart(goal, other))) beside.push(name);
    // One that waits for the files keeps them from the goals approved after it.
    taken.push(goal);
  }
  return beside;
}

export type FolderTools = {
  /** The git of a folder. */
  readonly git: (folder: string) => BranchGit;
  /** Installs the packages of a folder. */
  readonly install: (folder: string) => void;
};

const userSettings = ["user.name", "user.email", "core.autocrlf", "core.eol", "core.longpaths"];

/** Git in a folder as the person has set it up, without their hooks and signing. */
const plain = (git: BranchGit, folder: string) => (args: readonly string[]) =>
  git(["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", ...args], {
    cwd: folder,
    worktree: folder,
    userSettings: true,
  });

const optional = (read: () => string) => {
  try {
    return read().trim();
  } catch (error) {
    if (error instanceof SetupError) return "";
    throw error;
  }
};

/** Makes the goal's clone unless it is there; `published` gives what the default branch of origin has. */
export function prepareFolder(
  repositoryRoot: string,
  goal: string,
  published: () => string,
  { git, install }: FolderTools,
): string {
  const folder = goalFolder(repositoryRoot, goal);
  if (existsSync(folder)) return folder;
  const unfinished = `${folder}.new`;
  rmSync(unfinished, { recursive: true, force: true });
  mkdirSync(dirname(folder), { recursive: true });
  const source = git(repositoryRoot);
  source(["clone", "--quiet", "--local", "--no-checkout", repositoryRoot, unfinished], {
    cwd: dirname(folder),
  });
  const own = plain(git(unfinished), unfinished);
  own(["remote", "set-url", "origin", source(["remote", "get-url", "origin"]).trim()]);
  for (const name of userSettings) {
    const value = optional(() => source(["config", "--local", "--get", name]));
    if (value !== "") own(["config", name, value]);
  }
  // The clone has the commit only when a branch or tag of the loop's folder holds it.
  own(["fetch", "--quiet", repositoryRoot, `${published()}:refs/heads/goal/${goal}`]);
  own(["checkout", "--quiet", `goal/${goal}`]);
  install(unfinished);
  renameSync(unfinished, folder);
  return folder;
}

const packages = ["package.json", "package-lock.json", "workflow/package.json"];

/**
 * Merges what the default branch has into the goal's branch, between two threads, when nothing runs
 * in its folder. A conflict leaves the folder as it was and is a setup error.
 */
export function takeIn(folder: string, commit: string, { git, install }: FolderTools): boolean {
  const own = plain(git(folder), folder);
  if (own(["rev-list", "--count", `HEAD..${commit}`]).trim() === "0") return false;
  const changed = own(["diff", "--name-only", `HEAD...${commit}`]).split("\n");
  try {
    own(["merge", "--quiet", "--no-edit", "--no-verify", "-m", "Merge the default branch", commit]);
  } catch (error) {
    optional(() => own(["merge", "--abort"]));
    throw new SetupError(
      `the default branch could not be merged in ${folder}: ${(error as Error).message}`,
    );
  }
  if (changed.some((path) => packages.includes(path))) install(folder);
  return true;
}

/** `npm ci` with the npm that runs this program. */
export function installPackages(folder: string): void {
  const npm = process.env["npm_execpath"];
  if (npm === undefined) throw new SetupError("npm is unknown; start the loop with npm run loop.");
  const { status, stderr } = spawnSync(process.execPath, [npm, "ci", "--no-audit", "--no-fund"], {
    cwd: folder,
    encoding: "utf8",
    windowsHide: true,
  });
  if (status !== 0) throw new SetupError(`npm ci failed in ${folder}: ${stderr.trim().slice(-500)}`);
}

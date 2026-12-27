import { join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { processBranchGit } from "../git/branch-git.js";
import { harnessRoot } from "../harness-root.js";
import { SetupError } from "../host/setup-error.js";
import { readControl, setPaused } from "../loop/loop-control.js";
import { workflowPaths } from "../paths.js";
import { isOwnProject, projectVariable } from "../project-root.js";
import { gitHubHost, processGh } from "../publication/pull-request-host.js";
import { BesideGoals } from "./beside-goals.js";
import * as folders from "./goal-folders.js";
import { loopPaths, stopRequested, writeStopRequest, type LoopDocument } from "./loop-document.js";
import { processLoop } from "./supervise-loop.js";

const tools: folders.FolderTools = { git: processBranchGit, install: folders.installPackages };

/** What the default branch of origin has, fetched into the folder. */
function published(folder: string): string {
  const host = gitHubHost(processBranchGit(folder), processGh(folder));
  const branch = host.defaultBranch();
  const commit = host.fetch(branch);
  if (commit === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
  return commit;
}

/** The loops of further goals on this machine, beside a loop of the project. */
export function goalsBesideLoop(
  repositoryRoot: string,
  readLoop: (loopId: string) => LoopDocument | null,
  heldBack: () => string | null,
  log: (line: string) => void,
  signal: AbortSignal,
): BesideGoals {
  const paths = workflowPaths(repositoryRoot);
  const loops = loopPaths(repositoryRoot);
  const folderOf = (goal: string) => folders.goalFolder(repositoryRoot, goal);
  // A clone of the harness's own repository runs the program it holds.
  const isOwn = isOwnProject(repositoryRoot);
  const script = relative(harnessRoot, fileURLToPath(new URL("./loop-main.ts", import.meta.url)));
  return new BesideGoals({
    readLoop,
    stopRequested: (loopId) => stopRequested(loops, loopId),
    goals: (current) => folders.goalsBeside(paths, current),
    isClaimed: (goal) => folders.isClaimed(repositoryRoot, goal),
    claim: (goal) => folders.claim(repositoryRoot, goal, new Date()),
    unclaim: (goal) => folders.unclaim(repositoryRoot, goal),
    prepare: async (goal) => {
      const installs = { ...tools, install: isOwn ? tools.install : () => undefined };
      const folder = folders.prepareFolder(
        repositoryRoot,
        goal,
        () => published(repositoryRoot),
        installs,
      );
      folders.takeIn(folder, published(folder), installs);
    },
    newest: (goal) => folders.newestLoop(folderOf(goal)),
    run: (goal, args) => {
      const program = isOwn ? folderOf(goal) : harnessRoot;
      const env = { ...process.env, [projectVariable]: folderOf(goal) };
      const write = (text: string) => process.stdout.write(text.replace(/^(?=.)/gm, `[${goal}] `));
      return processLoop(join(program, script), program, write, env)(args);
    },
    follow: (goal, { isStopped, isPaused }) => {
      const own = loopPaths(folderOf(goal));
      const loop = folders.newestLoop(folderOf(goal));
      if (loop?.status !== "running") return;
      if (isStopped && !stopRequested(own, loop.loopId)) {
        writeStopRequest(own, loop.loopId, new Date());
      }
      const folder = own.folder(loop.loopId);
      if (readControl(folder).paused !== isPaused) setPaused(folder, null, isPaused, new Date());
    },
    isPaused: (loopId) => readControl(loops.folder(loopId)).paused,
    heldBack,
    sleep: (milliseconds) => delay(milliseconds, undefined, { signal }).catch(() => undefined),
    log,
    signal,
  });
}

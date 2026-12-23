// Command line of the loop: `npm run loop -- <options>` runs workflow threads and automatic tunings one after another
// until nothing changes, and exits with 0, 2 or 3 (see --help).
import { existsSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { composeWorkflow } from "../compose-workflow.js";
import { composeEvalContext } from "../evals/compose-eval-context.js";
import { setupErrorStatus } from "../graph/run-workflow.js";
import { interruptSignal } from "../host/interrupt-signal.js";
import { SetupError } from "../host/setup-error.js";
import { loadProfile, type Profile } from "../options/profile.js";
import { workflowPaths } from "../paths.js";
import { checkRepair, processNode } from "../self/self-checks.js";
import { bringsProgram, programDiffers, restoreSetAside, updateBlocker, updateCheckout } from "../self/checkout-update.js";
import { repairAfter, textOf } from "../self/self-repair.js";
import { processBranchGit } from "../git/branch-git.js";
import { Worktrees } from "../git/worktrees.js";
import { newThreadId } from "../graph/run-workflow.js";
import { gitHubHost, processGh } from "../publication/pull-request-host.js";
import { loopUsage, parseLoopArguments } from "./loop-arguments.js";
import { loopPaths, newLoopId, readLoopDocument, stopRequested } from "./loop-document.js";
import { pauseLoop } from "./pause-loop.js";
import { laneDefinitions } from "../lanes/lane-settings.js";
import { processLoop, selfRepairOption, superviseLoop } from "./supervise-loop.js";
import { hostLoopSteps, openLoopCheckpointer, runLoop, stopLoop, type LoopComposition } from "./run-loop.js";

// An unexpected error must not end with Node's status 1.
process.on("uncaughtException", (error) => {
  console.error(`npm run loop failed: ${error.stack ?? String(error)}`);
  process.exit(setupErrorStatus);
});

/** Composes the workflow, the loop's checkpointer and the evaluation context of the tuning; what a failure left open is closed. */
function composeLoop(repositoryRoot: string, profile: Profile, loopId: string, now: () => Date, log: (line: string) => void,
  signal: AbortSignal): LoopComposition {
  const paths = loopPaths(repositoryRoot);
  const opened: (() => void)[] = [];
  const close = () => {
    for (const closing of opened.splice(0).reverse()) closing();
  };
  try {
    // The loop's control file pauses the desktop lanes of the composed workflow.
    const workflow = composeWorkflow(repositoryRoot, profile, log, signal, { loopFolder: paths.folder(loopId) });
    opened.push(workflow.close);
    const checkpointer = openLoopCheckpointer(paths);
    opened.push(() => checkpointer.db.close());
    const evals = composeEvalContext(repositoryRoot, log, signal);
    opened.push(evals.close);
    const threadFolder = workflowPaths(repositoryRoot).threadFolder;
    return { checkpointer, steps: hostLoopSteps(loopId, { paths, workflow, threadFolder, evalContext: evals.context, gh: processGh(repositoryRoot), now, log }), close };
  } catch (error) {
    close();
    throw error;
  }
}

/** Runs the loop with `args` in a process of its own and repairs the program after a failure. */
function supervise(repositoryRoot: string, args: readonly string[], log: (line: string) => void): Promise<number> {
  const paths = loopPaths(repositoryRoot);
  const now = () => new Date();
  const signal = interruptSignal(log);
  const selfFolder = join(repositoryRoot, "out", "self");
  const backup = join(selfFolder, "set-aside");
  restoreSetAside(processBranchGit(repositoryRoot), repositoryRoot, backup);
  const readLoop = (loopId: string) => (existsSync(paths.document(loopId)) ? readLoopDocument(paths.document(loopId)) : null);
  return superviseLoop(args, {
    run: processLoop(fileURLToPath(import.meta.url), repositoryRoot, (text) => process.stdout.write(text)),
    readLoop, stopRequested: (loopId) => stopRequested(paths, loopId), log, signal,
    // Composed after the loop's process ended, and closed before the next one opens the same databases.
    repair: async (failure) => {
      const { context, close } = composeEvalContext(repositoryRoot, log, signal);
      try {
        const git = context.branchGit;
        const thread = readLoop(failure.loopId)?.iterations.at(-1)?.thread;
        const folders = [paths.folder(failure.loopId), ...(thread === undefined ? [] : [context.paths.threadFolder(thread)])].filter((folder) => existsSync(folder));
        return await repairAfter({
          agents: context.agents, worktrees: new Worktrees(git, repositoryRoot), createScratchFolder: context.createScratchFolder, now, log, git, store: context.store,
          settings: context.agentSettings(), repositoryRoot, selfFolder, newRepairId: () => newThreadId(now(), "self"),
          names: [userInfo().username, hostname()], node: processNode(signal), check: checkRepair, host: gitHubHost(git, processGh(repositoryRoot)),
          update: (commit, branch) => updateCheckout(git, repositoryRoot, commit, branch, backup), blocker: (commit, branch) => updateBlocker(git, repositoryRoot, commit, branch),
          programDiffers: (commit) => programDiffers(git, repositoryRoot, commit), bringsProgram: (commit) => bringsProgram(git, commit),
          runFiles: (loopId) => ({ folders, loopJson: textOf(paths.document(loopId)) }),
          sleep: (milliseconds) => delay(milliseconds, undefined, { signal }), stopRequested: () => stopRequested(paths, failure.loopId), signal,
        }, failure);
      } finally {
        close();
      }
    },
  });
}

async function main(): Promise<number> {
  const log = (line: string) => console.log(line);
  const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  let command;
  let profile;
  try {
    const given = process.argv.slice(2);
    const args = given.filter((option) => option !== selfRepairOption);
    command = parseLoopArguments(args);
    if (args.length < given.length && command.kind !== "help") {
      if (command.kind !== "resume" && !(command.kind === "start" && command.pullRequests)) throw new SetupError(`${selfRepairOption} goes with --pull-requests or --resume.`);
      return await supervise(repositoryRoot, args, log);
    }
    if (command.kind === "help") {
      log(loopUsage);
      return 0;
    }
    if (command.kind === "stop") return stopLoop(command.loopId, loopPaths(repositoryRoot), () => new Date(), log);
    profile = loadProfile(process.env);
    if (command.kind === "pause") return pauseLoop(command, { paths: loopPaths(repositoryRoot), lanes: laneDefinitions(profile.lanes), now: () => new Date(), log });
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    log(`Setup error: ${error.message}`);
    return setupErrorStatus;
  }

  const now = () => new Date();
  const signal = interruptSignal(log);
  return runLoop(command, {
    paths: loopPaths(repositoryRoot), compose: (loopId) => composeLoop(repositoryRoot, profile, loopId, now, log, signal), now, log, signal, newLoopId,
    lanes: laneDefinitions(profile.lanes).map((lane) => lane.name),
  });
}

process.exitCode = await main().catch((error: unknown) => {
  console.error(error instanceof SetupError ? `Setup error: ${error.message}` : `npm run loop failed: ${(error as Error).stack ?? String(error)}`);
  return setupErrorStatus;
});

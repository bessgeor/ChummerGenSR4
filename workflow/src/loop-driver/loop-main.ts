// Command line of the loop: `npm run loop -- <options>` runs workflow threads and automatic tunings one after another
// until nothing changes, and exits with 0, 2 or 3 (see --help).
import { existsSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { resolveAgentSettings } from "../agents/agent-settings.js";
import { composeWorkflow } from "../compose-workflow.js";
import { fixtureCaseFile } from "../cases/case-plan.js";
import { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { discoveryPaths } from "../discovery/discovery-paths.js";
import { discoveryThreadId } from "../discovery/thread-discovery.js";
import { composeEvalContext } from "../evals/compose-eval-context.js";
import type { EvalContext } from "../evals/eval-context.js";
import { setupErrorStatus } from "../graph/run-workflow.js";
import { interruptSignal } from "../host/interrupt-signal.js";
import { processMemoryGate } from "../host/memory-gate.js";
import { SetupError } from "../host/setup-error.js";
import { harnessRoot } from "../harness-root.js";
import { readControl } from "../loop/loop-control.js";
import { loadProfile, type Profile } from "../options/profile.js";
import { workflowPaths } from "../paths.js";
import { projectRoot } from "../project-root.js";
import { processOpenSpecCli } from "../fixes/fix-archiver.js";
import { checkRepair, processNode } from "../self/self-checks.js";
import { abilityWork, developAbility, type AbilityRequest } from "../self/develop-ability.js";
import { buildTool } from "../self/build-tool.js";
import { programRepository, restoreProgram, type ProgramRepository } from "../self/program-repository.js";
import { repairAfter } from "../self/self-repair.js";
import { littleRoom, subscriptionUse } from "../self/subscription-use.js";
import { textOf } from "../self/self-work.js";
import { isExpected } from "../publication/merge-once-passed.js";
import { newThreadId } from "../graph/run-workflow.js";
import { rulesInForce } from "../goal/rules-in-force.js";
import { standingLines } from "../goal/goals-here.js";
import { processGh } from "../publication/pull-request-host.js";
import { loopUsage, parseLoopArguments } from "./loop-arguments.js";
import { earlierThread, loopPaths, newLoopId, readLoopDocument, stopRequested } from "./loop-document.js";
import { LoopDashboard, noDashboardOption, withDashboard } from "./loop-dashboard.js";
import { trialCount } from "./count-trial.js";
import { hostDesktop } from "./host-trial.js";
import { pauseLoop } from "./pause-loop.js";
import { laneDefinitions } from "../lanes/lane-settings.js";
import { aheadWork, guarded } from "./host-ahead.js";
import { evidenceFrom, toolWork } from "./host-tool.js";
import { retroBeside, retroWork } from "./host-retro.js";
import { BesideRound, pausesWithLoop, sleepUnlessStopped } from "./beside-round.js";
import { besideOption } from "./beside-goals.js";
import { goalsBesideLoop } from "./host-goals.js";
import { handsOverOption, processLoop, selfRepairOption, superviseLoop, type SupervisorDependencies } from "./supervise-loop.js";
import { hostLoopSteps, openLoopCheckpointer, runLoop, stopLoop, type LoopComposition } from "./run-loop.js";

// An unexpected error must not end with Node's status 1.
process.on("uncaughtException", (error) => {
  console.error(`npm run loop failed: ${error.stack ?? String(error)}`);
  process.exit(setupErrorStatus);
});

/** Composes the workflow, the loop's checkpointer and the evaluation context of the tuning; what a failure left open is closed. */
function composeLoop(repositoryRoot: string, profile: Profile, loopId: string, now: () => Date, log: (line: string) => void,
  signal: AbortSignal, lookedAt: string | null, isBeside: boolean): LoopComposition {
  const paths = loopPaths(repositoryRoot);
  const opened: (() => void)[] = [];
  const close = () => {
    for (const closing of opened.splice(0).reverse()) closing();
  };
  try {
    // The loop's control file pauses the desktop lanes of the composed workflow.
    const workflow = composeWorkflow(repositoryRoot, profile, log, signal, { loopFolder: paths.folder(loopId) });
    opened.push(workflow.close);
    for (const line of standingLines(workflowPaths(repositoryRoot))) log(line);
    const checkpointer = openLoopCheckpointer(paths);
    opened.push(() => checkpointer.db.close());
    const evals = composeEvalContext(repositoryRoot, log, signal);
    opened.push(evals.close);
    const threadFolder = workflowPaths(repositoryRoot).threadFolder;
    return { checkpointer, steps: hostLoopSteps(loopId, {
      paths, workflow, threadFolder, evalContext: evals.context, gh: processGh(repositoryRoot), now, log,
      ...(isBeside ? { isBeside, handOver: (thread: string) => (thread === lookedAt ? null : "its folder takes in the default branch") } : lookedAt === null ? {} : { handOver: handOver(selfFolderOf(repositoryRoot), threadFolder, () => readLoopDocument(paths.document(loopId)).options.pullRequests === true && lookedAt, now, log) }),
    }), close };
  } catch (error) {
    close();
    throw error;
  }
}

/**
 * Asks between two threads whether the supervisor has work on the program; a GitHub that does not answer is asked after the
 * next thread. `lookedAt` is the thread it looked at last, or false for a loop that publishes nothing.
 */
function handOver(selfFolder: string, threadFolder: (thread: string) => string, lookedAt: () => string | false, now: () => Date, log: (line: string) => void) {
  const isLimited = roomOf(now, log);
  return (thread: string): string | null => {
    const done = lookedAt();
    if (done === false || done === thread) return null;
    try {
      return abilityWork(programIn(selfFolder).host, selfFolder, threadFolder(thread), thread, now(), isLimited);
    } catch (error) {
      if (!isExpected(error)) throw error;
      log(`The loop's proposals and coverage could not be looked at: ${error.message}`);
      return null;
    }
  };
}

/** Whether the subscription that the CLI of the loop's jobs is signed in to has little room. */
const roomOf = (now: () => Date, log: (line: string) => void) => littleRoom(() => subscriptionUse(resolveAgentSettings(loadProfile(process.env).agents, process.env).executables.claude, process.env), now, log);

/** The records of the loop's work on the program, which are output of its runs and lie in the project's folder. */
const selfFolderOf = (repositoryRoot: string) => join(repositoryRoot, "out", "self");
const setAside = (selfFolder: string) => join(selfFolder, "set-aside");
/** The harness's repository, where every change of the program goes; the loop's fixes, cases and tunings go to the project's. */
const programIn = (selfFolder: string): ProgramRepository => programRepository(harnessRoot, setAside(selfFolder));

/** Runs the loop with `args` in a process of its own, repairs the program after a failure and builds abilities it lacks. */
function supervise(repositoryRoot: string, args: readonly string[], log: (line: string) => void, dashboard: LoopDashboard | null): Promise<number> {
  const paths = loopPaths(repositoryRoot);
  const now = () => new Date();
  const signal = interruptSignal(log);
  const selfFolder = selfFolderOf(repositoryRoot);
  const isLimited = roomOf(now, log);
  restoreProgram(harnessRoot, setAside(selfFolder));
  const readLoop = (loopId: string) => (existsSync(paths.document(loopId)) ? readLoopDocument(paths.document(loopId)) : null);
  /** What a change of the program works with. */
  const programOf = (context: EvalContext, loopId: string, thread: string | undefined, signal: AbortSignal) => {
    // The thread's discovery has a folder of its own, which names why one of its jobs failed.
    const threadFolders = thread === undefined ? [] : [context.paths.threadFolder(thread), discoveryPaths(repositoryRoot).thread(discoveryThreadId(thread)).root];
    const folders = [paths.folder(loopId), ...threadFolders].filter((folder) => existsSync(folder));
    return {
      ...programIn(selfFolder), agents: context.agents, createScratchFolder: context.createScratchFolder, now, log, store: context.store,
      settings: context.agentSettings(), selfFolder,
      quota: new QuotaWaiter(loopId, sleepUnlessStopped(() => stopRequested(paths, loopId)), log),
      names: [userInfo().username, hostname()], node: processNode(signal), check: checkRepair, reviewRules: () => rulesInForce(repositoryRoot), openSpec: processOpenSpecCli(harnessRoot),
      runFiles: (id: string) => ({ folders, loopJson: textOf(paths.document(id)) }),
      sleep: (milliseconds: number) => delay(milliseconds, undefined, { signal }), stopRequested: () => stopRequested(paths, loopId), signal,
    };
  };
  /** Composed for one piece of work. Beside a thread, both processes have the store open, which waits for the other's writes. */
  const withProgram = async <T>(loopId: string, thread: string | undefined, use: (program: ReturnType<typeof programOf>, context: EvalContext) => Promise<T>, ends = signal): Promise<T> => {
    const { context, close } = composeEvalContext(repositoryRoot, log, ends);
    try {
      return await use(programOf(context, loopId, thread, ends), context);
    } finally {
      close();
    }
  };
  const memory = () => processMemoryGate(loadProfile(process.env).memory, log);
  /** What pauses with the loop beside a thread, whose own work needs the memory, too. */
  const besideThread = (loopId: string, program: ReturnType<typeof programOf>) => pausesWithLoop(paths.folder(loopId), program.stopRequested, async (...run) => {
    await memory().wait("check beside the thread", { signal: program.signal });
    return program.node(...run);
  }, program.signal);
  const develop = (request: AbilityRequest, ends: AbortSignal) => withProgram(request.loopId, request.thread, (program, context) => {
    const beside = request.only === "beside" ? besideThread(request.loopId, program) : {};
    return developAbility({
      ...program, newAbilityId: () => newThreadId(now(), "ability"), threadFolder: context.paths.threadFolder, caseFile: fixtureCaseFile(repositoryRoot), isLimited,
      ...hostDesktop(repositoryRoot, paths, readLoop(request.loopId)!.options.arguments, log, ends),
      countTrial: trialCount(repositoryRoot, harnessRoot, { ...program, ...beside }.node), ...beside,
    }, request);
  }, ends);
  const retro = (loopId: string, thread: string) => retroWork(workflowPaths(repositoryRoot), now, (topic, ending) => withProgram(loopId, thread, (program, context) => retroBeside({
    ...context, quota: program.quota, agents: guarded(context.agents, besideThread(loopId, program).beforeJob),
  }, topic), AbortSignal.any([signal, ending])));
  const tool = (loopId: string, thread: string) => toolWork(workflowPaths(repositoryRoot), now, { host: programIn(selfFolder).host, isLimited }, (due, ending) => withProgram(loopId, thread, (program, context) => buildTool({
    ...program, ...besideThread(loopId, program), newToolId: () => newThreadId(now(), "tool"), isLimited, copyEvidence: evidenceFrom(context.paths),
  }, loopId, due), AbortSignal.any([signal, ending])));
  const threadFolder = workflowPaths(repositoryRoot).threadFolder;
  const beside = new BesideRound({
    readLoop, stopRequested: (loopId) => stopRequested(paths, loopId), log, earlierThread: (loopId) => earlierThread(paths, loopId),
    due: (loopId, { thread, isEarlier }, awaiting) => {
      if (readControl(paths.folder(loopId)).paused) return null;
      const ability = awaiting.has("ability") ? null : abilityWork(programIn(selfFolder).host, selfFolder, isEarlier ? null : threadFolder(thread), thread, now(), isLimited, true);
      if (ability === null) return (awaiting.has("tool") ? null : tool(loopId, thread)) ?? retro(loopId, thread) ?? aheadWork(repositoryRoot, paths.folder(loopId), readLoop(loopId)!, () => stopRequested(paths, loopId), log, signal);
      return { kind: "ability", reason: ability, run: (ending) => develop({ loopId, thread, isIdle: false, only: "beside", isEarlier }, AbortSignal.any([signal, ending])) };
    },
    heldBack: () => memory().shortage() ?? (isLimited() ? "the week has little room in the subscription" : null),
  });
  const dependencies: SupervisorDependencies = {
    beside, otherGoals: goalsBesideLoop(repositoryRoot, readLoop, () => memory().shortage() ?? (isLimited() ? "the week has little room in the subscription" : null), log, signal),
    run: processLoop(fileURLToPath(import.meta.url), harnessRoot, (text) => process.stdout.write(text)),
    readLoop, stopRequested: (loopId) => stopRequested(paths, loopId), log, signal,
    sleep: (milliseconds) => delay(milliseconds, undefined, { signal }).catch(() => undefined),
    repair: (failure) => withProgram(failure.loopId, readLoop(failure.loopId)?.iterations.at(-1)?.thread,
      (program) => repairAfter({ ...program, newRepairId: () => newThreadId(now(), "self") }, failure)),
    develop: (request) => develop(request, signal),
  };
  return superviseLoop(args, dashboard === null ? dependencies : withDashboard(dependencies, dashboard));
}

type Supervised = { readonly given: readonly string[]; readonly lookedAt: string | null; readonly isBeside: boolean };

/** The command line without what the supervisor adds to it. */
function withoutSupervisor(given: readonly string[]): Supervised {
  const at = given.findIndex((option) => option === handsOverOption || option === besideOption);
  if (at < 0) return { given, lookedAt: null, isBeside: false };
  return { given: given.filter((_, index) => index !== at && index !== at + 1), lookedAt: given[at + 1] ?? null, isBeside: given[at] === besideOption };
}

/** Ends the dashboard with the loop: the command returns, and nothing of it stays. */
async function endingWith(dashboard: LoopDashboard | null, log: (line: string) => void, loop: Promise<number>): Promise<number> {
  try {
    return await loop;
  } finally {
    if (dashboard?.stop() === true) log("The dashboard ends with the loop; `npm run dashboard` shows it again.");
  }
}

async function main(): Promise<number> {
  const log = (line: string) => console.log(line);
  const repositoryRoot = projectRoot;
  let command;
  let profile;
  let lookedAt: string | null = null;
  let isBeside = false;
  let dashboard: LoopDashboard | null = null;
  try {
    const { given, lookedAt: thread, isBeside: beside } = withoutSupervisor(process.argv.slice(2));
    lookedAt = thread;
    isBeside = beside;
    const args = given.filter((option) => option !== selfRepairOption && option !== noDashboardOption);
    command = parseLoopArguments(args);
    const runs = command.kind === "start" || command.kind === "resume";
    if (given.includes(noDashboardOption) && !runs && command.kind !== "help") throw new SetupError(`${noDashboardOption} goes with a start or --resume.`);
    // The process a supervisor runs the loop in leaves it to the supervisor, which also outlives the loop's failures.
    if (runs && thread === null && !given.includes(noDashboardOption)) {
      dashboard = new LoopDashboard(fileURLToPath(new URL("../dashboard/dashboard-main.ts", import.meta.url)), harnessRoot, log);
    }
    if (given.includes(selfRepairOption) && command.kind !== "help") {
      if (command.kind !== "resume" && !(command.kind === "start" && command.pullRequests)) throw new SetupError(`${selfRepairOption} goes with --pull-requests or --resume.`);
      return await endingWith(dashboard, log, supervise(repositoryRoot, args, log, dashboard));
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
  dashboard?.start();
  return endingWith(dashboard, log, runLoop(command, {
    paths: loopPaths(repositoryRoot), compose: (loopId) => composeLoop(repositoryRoot, profile, loopId, now, log, signal, lookedAt, isBeside), now, log, signal, newLoopId,
    lanes: laneDefinitions(profile.lanes).map((lane) => lane.name),
  }));
}

process.exitCode = await main().catch((error: unknown) => {
  console.error(error instanceof SetupError ? `Setup error: ${error.message}` : `npm run loop failed: ${(error as Error).stack ?? String(error)}`);
  return setupErrorStatus;
});

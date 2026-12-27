// The parity workflow composed on this machine: the host, the steps, the services, the workflow graph and its checkpointers.
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { openCheckpointSaver } from "./graph/checkpoint-database.js";
import { agentRunners } from "./agents/agent-runners.js";
import { planCases } from "./cases/case-plan.js";
import { hostCheckCapture } from "./diagnosis/check-capture.js";
import { DiagnosisService } from "./diagnosis/diagnosis-service.js";
import { unattendedProblems } from "./evals/certificate.js";
import { fixesRootOf, openSpecArchiver, processOpenSpecCli } from "./fixes/fix-archiver.js";
import { QuotaWaiter } from "./diagnosis/quota-waiter.js";
import { processGit } from "./diagnosis/source-snapshot.js";
import { discoveryPaths } from "./discovery/discovery-paths.js";
import { composeDiscovery, hostDiscovery } from "./discovery/discovery-runner.js";
import { registryPaths } from "./discovery/registry.js";
import { RunnerDiscovery } from "./discovery/thread-discovery.js";
import { brokenWaysHere, guardedHere } from "./goal/goals-here.js";
import { metGoalsFolder, recordMet } from "./goal/met-goal.js";
import { coverageFolder, readCoverageGoal } from "./coverage/coverage-goal.js";
import { CoverageService } from "./coverage/coverage-service.js";
import { ProcessGoalHost } from "./goal/goal-host.js";
import { rulesInForce } from "./goal/rules-in-force.js";
import { GoalService } from "./goal/goal-service.js";
import { buildWorkflowGraph } from "./graph/workflow-graph.js";
import { runWorkflow, threadProgress, type RunDependencies, type RunRequest, type ThreadProgress } from "./graph/run-workflow.js";
import { HostSteps } from "./host-steps.js";
import { processMemoryGate } from "./host/memory-gate.js";
import { ProcessHostRunner } from "./host/host-runner.js";
import { controlFilePauses, hostLanePool } from "./lanes/host-lanes.js";
import { laneDefinitions } from "./lanes/lane-settings.js";
import { startAgentWithRider } from "./lanes/rider-dispatch.js";
import { createScratchFolder } from "./host/scratch-folder.js";
import { processBranchGit } from "./git/branch-git.js";
import { headBranch, integrate } from "./git/integration.js";
import { Worktrees } from "./git/worktrees.js";
import { threadTraces } from "./thread-traces.js";
import { sqliteCheckpointedThread } from "./graph/checkpointed-thread.js";
import { LoopService } from "./loop/loop-service.js";
import { recordThreadPause } from "./loop/thread-pauses.js";
import type { Command } from "./options/arguments.js";
import { machineCpuPool, modelSlots } from "./options/machine-limits.js";
import { localDataFolder, type Profile } from "./options/profile.js";
import { resolveRunOptions } from "./options/run-options.js";
import { threadSuite } from "./cases/suite.js";
import { workflowPaths } from "./paths.js";
import { hostAttemptBuild, hostNarrowCheck } from "./repair/attempt-host.js";
import { RepairService } from "./repair/repair-service.js";
import { CaptureStep, readEnvironmentFingerprint } from "./steps/capture-step.js";
import { CompareStep, reportPath } from "./steps/compare-step.js";
import { readCaseDetails } from "./steps/case-details.js";
import { readDocument } from "./steps/read-document.js";
import { CompareReportSchema } from "../../contracts/generated/typescript/parity-compare-report.js";
import { captureInputs, changedInputs } from "./steps/input-fingerprints.js";
import { StepStore } from "./steps/step-store.js";
import { SqliteStore } from "./store/sqlite-store.js";
import { hostLevelCapture } from "./widening/level-capture.js";
import { WideningService } from "./widening/widening-service.js";

/** The workflow composed once: it runs or resumes threads, one after another, until it is closed. */
export type ComposedWorkflow = {
  /** Runs or resumes a thread as `npm start` does and returns its exit status; a start given `request.threadId` runs its new thread under that ID. */
  readonly run: (command: Exclude<Command, { kind: "help" }>, request?: RunRequest) => Promise<number>;
  /** Whether the thread `threadId` started, and the exit status of one that finished. */
  readonly progress: (threadId: string) => Promise<ThreadProgress>;
  /** Closes the store and the checkpoint databases. */
  readonly close: () => void;
};

/** How the workflow is composed for a loop: the loop's folder, whose control file pauses the desktop lanes of its threads. */
export type CompositionOptions = { readonly loopFolder?: string };

/**
 * Composes the workflow of `npm start` for the repository; `signal` aborts the running steps of a thread (Ctrl+C). Composed
 * for a loop, a desktop command takes no lane the loop's control file pauses.
 */
export function composeWorkflow(repositoryRoot: string, profile: Profile, log: (line: string) => void, signal?: AbortSignal,
  composition: CompositionOptions = {}): ComposedWorkflow {
  const paths = workflowPaths(repositoryRoot);
  mkdirSync(paths.workflowFolder, { recursive: true });
  const now = () => new Date();
  const definitions = laneDefinitions(profile.lanes);
  const pauses = composition.loopFolder === undefined ? null : controlFilePauses(composition.loopFolder, definitions, log, now);
  const lanes = hostLanePool(definitions, localDataFolder(process.env), log, startAgentWithRider, pauses);
  // Model jobs, builds and captures wait at one memory gate while free memory is short.
  const memory = processMemoryGate(profile.memory, log);
  const host = new ProcessHostRunner(repositoryRoot, lanes, machineCpuPool(profile, memory, process.env),
    (text) => process.stdout.write(text));
  const stepStore = new StepStore(paths.steps);
  const goalHost = new ProcessGoalHost(paths, host, hostAttemptBuild(paths, host), hostLevelCapture(paths, host, createScratchFolder));
  const steps = new HostSteps(paths, host,
    new CaptureStep({ paths, host, store: stepStore, log, now, createScratchFolder, changedInputs }),
    new CompareStep({ paths, host, store: stepStore, log, now, changedInputs }), stepStore, now, createScratchFolder, goalHost);

  // Diagnosis and repair share the model pools and the count of quota waits.
  const agents = agentRunners(process.env, memory, modelSlots(process.env));
  const quota = new QuotaWaiter(randomBytes(8).toString("hex"), undefined, log);
  const diagnosis = new DiagnosisService({
    repositoryRoot, threadFolder: paths.threadFolder, agents, quota,
    git: processGit(repositoryRoot), allCases: (caseFile) => planCases(caseFile, [], []).cases,
    readReport: (runFolder) => readDocument(join(runFolder, reportPath), CompareReportSchema),
    checkCapture: hostCheckCapture(paths, host, createScratchFolder), createScratchFolder, now, log,
  });
  const branchGit = processBranchGit(repositoryRoot);
  const worktrees = new Worktrees(branchGit, repositoryRoot);
  const reviewRules = () => rulesInForce(repositoryRoot);
  const repair = new RepairService({
    threadFolder: paths.threadFolder, agents, quota, build: hostAttemptBuild(paths, host), narrowCheck: hostNarrowCheck(paths, host, createScratchFolder),
    createScratchFolder, git: branchGit, worktrees, reviewRules, now, log,
  });

  const widening = new WideningService({
    threadFolder: paths.threadFolder, build: hostAttemptBuild(paths, host), capture: hostLevelCapture(paths, host, createScratchFolder),
    allCases: (caseFile) => planCases(caseFile, [], []).cases, git: branchGit, worktrees, now, log,
    fixes: { root: fixesRootOf(repositoryRoot), archive: openSpecArchiver(processOpenSpecCli(paths.harnessRoot)) },
    inputs: {
      environment: (environmentSignal) => readEnvironmentFingerprint(paths, host, createScratchFolder, "environment widening", environmentSignal),
      // The levels run widened builds, so the thread's candidate folder is not an input of theirs.
      changed: (options, fingerprints) => changedInputs(paths, options, fingerprints, captureInputs.filter((name) => name !== "candidate")),
    },
  });

  const checkpointer = openCheckpointSaver(paths.checkpoints);
  // A thread's discovery is a discovery thread like those of npm run discover, in their checkpointer and folders.
  const folders = discoveryPaths(repositoryRoot);
  let store: SqliteStore | undefined;
  let discoveryCheckpointer: SqliteSaver | undefined;
  const close = () => {
    store?.close();
    checkpointer.db.close();
    discoveryCheckpointer?.db.close();
  };
  try {
    store = new SqliteStore(paths.store);
    mkdirSync(folders.root, { recursive: true });
    discoveryCheckpointer = openCheckpointSaver(folders.checkpoints);
    const discovery = new RunnerDiscovery(composeDiscovery({
      repositoryRoot, paths, folders, registry: registryPaths(repositoryRoot), git: processGit(repositoryRoot), host: hostDiscovery(paths, host, steps, createScratchFolder),
      agents, quota, createScratchFolder, checkpointer: discoveryCheckpointer, store, now, log,
    }), log, (threadId, pause) => recordThreadPause(paths.threadFolder(threadId), pause));
    const loop = new LoopService({
      threadFolder: paths.threadFolder, integrate: (request) => integrate(branchGit, worktrees, request, { log }),
      removeWorktree: (folder) => worktrees.remove(folder), now,
      recordMet: (goal, threadId) => recordMet(metGoalsFolder(paths.workflowFolder), goal, threadId, now()),
    });
    const allCases = (caseFile: string) => planCases(caseFile, [], []).cases;
    const goal = new GoalService({
      repositoryRoot, threadFolder: paths.threadFolder, agents, quota, widening, worktrees,
      host: goalHost, capturedApp: paths.candidateApp, coverage: new CoverageService({ host: goalHost, folder: coverageFolder(paths.workflowFolder), readGoal: (name) => readCoverageGoal(repositoryRoot, name), allCases, now, log }),
      git: branchGit, reviewRules, sourceGit: processGit(repositoryRoot), allCases, createScratchFolder, now, log, guarded: () => guardedHere(paths), brokenWays: (source, suite) => brokenWaysHere(paths, source, suite),
    });
    const graph = buildWorkflowGraph(steps, diagnosis, repair, widening, loop, discovery, goal).compile({ checkpointer, store });
    const dependencies: RunDependencies = {
      graph,
      resolveOptions: (start) => resolveRunOptions(start.arguments, profile, process.env, repositoryRoot),
      prepareThread: (start, options, threadId) => threadSuite(start.arguments, options, repositoryRoot, paths.threadFolder(threadId)),
      planCases: (options) => planCases(options.caseFile, options.cases, options.captures),
      readCase: readCaseDetails,
      certificateProblems: unattendedProblems,
      head: () => headBranch(branchGit),
      threadTraces: (threadId) => threadTraces({
        threadFolder: paths.threadFolder, discoveryThreadFolder: (id) => folders.thread(id).root, git: branchGit,
      }, threadId),
      checkpointedThread: (threadId) => sqliteCheckpointedThread(checkpointer, threadId),
      recordPause: (threadId, pause) => recordThreadPause(paths.threadFolder(threadId), pause),
      log,
      now,
      ...(signal === undefined ? {} : { signal }),
    };
    return { run: (command, request = {}) => runWorkflow(command, dependencies, request), progress: (threadId) => threadProgress(graph, threadId, dependencies.threadTraces), close };
  } catch (error) {
    close();
    throw error;
  }
}

// The trial of a new ability on this machine: a changed capture tool drives both real apps, and its window tests run, on the desktop lanes of the loop.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { childEnvironment } from "../agents/child-environment.js";
import { ProcessGoalHost } from "../goal/goal-host.js";
import { CpuPool, defaultCpuPoolSize } from "../host/cpu-pool.js";
import { ProcessHostRunner } from "../host/host-runner.js";
import { processMemoryGate } from "../host/memory-gate.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { controlFilePauses, hostLanePool } from "../lanes/host-lanes.js";
import type { LanePauses } from "../lanes/lane-pool.js";
import { laneDefinitions, type LaneDefinition } from "../lanes/lane-settings.js";
import { startAgentWithRider } from "../lanes/rider-dispatch.js";
import { readControl } from "../loop/loop-control.js";
import { loadProfile, localDataFolder } from "../options/profile.js";
import { resolveRunOptions, type RunOptions } from "../options/run-options.js";
import { workflowPaths } from "../paths.js";
import type { TrialRun, WindowTestRun } from "../self/develop-ability.js";
import { hostAttemptBuild } from "../repair/attempt-host.js";
import { secrets } from "../self/self-checks.js";
import { runCaptureRunner } from "../steps/capture-step.js";
import { hostLevelCapture } from "../widening/level-capture.js";
import { parseLoopArguments } from "./loop-arguments.js";
import { stopRequested, type LoopPaths } from "./loop-document.js";
import { adapter } from "../adapter.js";
import { withAppSource } from "./app-source.js";

const windowTests = "parity/tests/Parity.Hosted.Tests/Parity.Hosted.Tests.csproj";
const timeoutMilliseconds = 20 * 60_000;
const stopPollMilliseconds = 5_000;
const keptCharacters = 6_000;

/** The pauses of a loop's lanes for work outside its graph: a loop that is paused as a whole pauses every lane, too. */
export function trialPauses(loopFolder: string, lanes: readonly LaneDefinition[], log: (line: string) => void): LanePauses {
  const pauses = controlFilePauses(loopFolder, lanes, log, () => new Date());
  return { ...pauses, paused: () => (readControl(loopFolder).paused ? new Set(lanes.map((lane) => lane.name)) : pauses.paused()) };
}

/**
 * What runs on the lanes of a loop: `use` gets a host whose processes have no key and end in time, and tells what came of
 * them. With `isBlamed` an error once a process ran is the changed code's doing, and otherwise only a process that took too long.
 */
type OnLanes = <T>(loopId: string, isBlamed: boolean, use: (host: ProcessHostRunner, options: RunOptions, signal: AbortSignal) => Promise<T>) => Promise<T | { readonly problem: string; readonly isLate: boolean }>;

/** Runs trials and window tests under a loop's options, on its lanes. A stop request ends the wait for a lane; what the changed code does wrong is the result. */
export function hostDesktop(repositoryRoot: string, loops: LoopPaths, loopOptions: readonly string[], log: (line: string) => void, signal: AbortSignal): { readonly runTrial: TrialRun; readonly runWindowTests: WindowTestRun } {
  const paths = workflowPaths(repositoryRoot);
  const onLanes: OnLanes = async (loopId, isBlamed, use) => {
    const command = parseLoopArguments([...loopOptions]);
    if (command.kind !== "start") throw new SetupError(`Loop ${loopId} records options that start no loop.`);
    const profile = loadProfile(process.env);
    // Only here is the changed code started without keys and ended in time; an agent on another machine does neither.
    const lanes = laneDefinitions(profile.lanes).filter((lane) => lane.kind === "local");
    if (lanes.length === 0) throw new SetupError("The profile declares no local desktop lane for a trial.");
    if (stopRequested(loops, loopId)) throw new SetupError("The loop was asked to stop before the trial.");
    const ended = new AbortController();
    const processes = new Map<ChildProcess, NodeJS.Timeout>();
    let output = "";
    let [isStarted, isLate] = [false, false];
    // The changed code gets no key, and each of its processes only so much time once it runs. No build server outlives a build.
    const start = ((program: string, args: readonly string[], options: object) => {
      const child = spawn(program, [...args], { ...options, env: childEnvironment(process.env, secrets, { MSBUILDDISABLENODEREUSE: "1", UseSharedCompilation: "false" }) });
      isStarted = true;
      processes.set(child, setTimeout(() => {
        isLate = true;
        ended.abort();
      }, timeoutMilliseconds));
      const forget = () => {
        clearTimeout(processes.get(child));
        processes.delete(child);
      };
      child.once("close", forget).once("error", forget);
      return child;
    }) as typeof spawn;
    const stops = setInterval(() => {
      if (processes.size === 0 && stopRequested(loops, loopId)) ended.abort();
    }, stopPollMilliseconds);
    const host = new ProcessHostRunner(
      repositoryRoot, hostLanePool(lanes, localDataFolder(process.env), log, startAgentWithRider, trialPauses(loops.folder(loopId), lanes, log)),
      new CpuPool(profile.cpuPool ?? defaultCpuPoolSize(), processMemoryGate(profile.memory, log)), (text) => {
        output = (output + text).slice(-keptCharacters);
        process.stdout.write(text);
      }, start,
    );
    // Asked before each process, too: a free lane would be taken before the next look.
    const run = host.run.bind(host);
    host.run = (command) => {
      if (stopRequested(loops, loopId)) ended.abort();
      return run(command);
    };
    try {
      return await use(host, resolveRunOptions(command.arguments, profile, process.env, repositoryRoot), AbortSignal.any([signal, ended.signal]));
    } catch (error) {
      if (signal.aborted || !isStarted || (ended.signal.aborted && !isLate) || (!isBlamed && !isLate) || !(error instanceof SetupError)) throw error;
      return { problem: `${isLate ? `It did not end within ${timeoutMilliseconds / 60_000} minutes.` : error.message}\n${output}`, isLate };
    } finally {
      for (const timer of processes.values()) clearTimeout(timer);
      clearInterval(stops);
    }
  };
  /** The built app of each ability's folder. */
  const candidates = new Map<string, string>();
  /** Builds the app of a source tree for trials of its own, since a thread may build the loop's meanwhile. No ability changes the app, so one build does for all its trials. */
  const candidateOf = async (loopId: string, tree: string, folder: string): Promise<string | { readonly problem: string; readonly isLate: boolean }> => {
    const output = join(folder, "candidate");
    const built = candidates.get(output);
    if (built !== undefined) return built;
    mkdirSync(output, { recursive: true });
    const log = join(output, "build.log");
    const status = await withAppSource(repositoryRoot, tree, folder, (source) => onLanes(loopId, false, (host, _, stop) => hostAttemptBuild(paths, host)({ label: "build the app for the ability trial", source, output, log, signal: stop })));
    if (typeof status !== "number") return status;
    if (status !== 0) throw new SetupError(`the app for the trial could not be built (exit ${status}, ${log})`);
    const executable = join(output, "bin", adapter.executable);
    candidates.set(output, executable);
    return executable;
  };
  const trialWith = (candidateExecutable: string, { loopId, tree, caseFile, caseName }: Parameters<TrialRun>[0]) =>
    // Both sides live: the cache holds nothing of a changed tool, and is not to.
    onLanes(loopId, true, (host, options, stop) => runCaptureRunner({
      paths: { ...paths, captureTools: join(tree, "parity", "src", "Parity.Capture", "bin", "Release", "net10.0-windows") }, host, createScratchFolder,
      options: { ...options, caseFile, cases: [], captures: [], canonicalCache: null }, selection: { cases: [caseName], captures: null }, subject: "ability trial", candidateExecutable, signal: stop,
    }));
  return {
    runTrial: async (request) => {
      const candidate = await candidateOf(request.loopId, request.tree, dirname(request.caseFile));
      return typeof candidate === "string" ? trialWith(candidate, request) : candidate;
    },
    runWindowTests: ({ loopId, tree, folder, classes }) => onLanes(loopId, false, async (host, _, stop) => {
      const goalHost = new ProcessGoalHost(paths, host, hostAttemptBuild(paths, host), hostLevelCapture(paths, host, createScratchFolder));
      const outcome = await goalHost.test({
        label: "ability window tests", source: tree, project: windowTests, desktop: true, folder, signal: stop, filter: classes.map((name) => `FullyQualifiedName~Parity.Hosted.Tests.${name}.`).join("|"),
      });
      return { ...(outcome.passed || outcome.names === undefined ? {} : { failed: outcome.names }), problem: outcome.passed ? null : `${outcome.stage === "build" ? "They do not build:\n" : ""}${outcome.failures.join("\n")}` };
    }),
  };
}

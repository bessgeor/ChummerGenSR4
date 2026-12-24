// The trial of a new ability on this machine: a changed capture tool drives both real apps on the desktop lanes of the loop.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { childEnvironment } from "../agents/child-environment.js";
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
import { resolveRunOptions } from "../options/run-options.js";
import { workflowPaths } from "../paths.js";
import type { TrialRun } from "../self/develop-ability.js";
import { secrets } from "../self/self-checks.js";
import { runCaptureRunner } from "../steps/capture-step.js";
import { parseLoopArguments } from "./loop-arguments.js";
import { stopRequested, type LoopPaths } from "./loop-document.js";

const timeoutMilliseconds = 20 * 60_000;
const stopPollMilliseconds = 5_000;
const keptCharacters = 6_000;

/** The pauses of a loop's lanes for work outside its graph: a loop that is paused as a whole pauses every lane, too. */
export function trialPauses(loopFolder: string, lanes: readonly LaneDefinition[], log: (line: string) => void): LanePauses {
  const pauses = controlFilePauses(loopFolder, lanes, log, () => new Date());
  return { ...pauses, paused: () => (readControl(loopFolder).paused ? new Set(lanes.map((lane) => lane.name)) : pauses.paused()) };
}

/** Runs trials under a loop's options, on its lanes. A stop request ends the wait for a lane; what the changed tool does wrong is the trial's result. */
export function hostTrial(repositoryRoot: string, loops: LoopPaths, loopOptions: readonly string[], log: (line: string) => void, signal: AbortSignal): TrialRun {
  return async ({ loopId, tree, caseFile, caseName }) => {
    const command = parseLoopArguments([...loopOptions]);
    if (command.kind !== "start") throw new SetupError(`Loop ${loopId} records options that start no loop.`);
    const profile = loadProfile(process.env);
    const paths = workflowPaths(repositoryRoot);
    // Only here is the changed tool started without keys and ended in time; an agent on another machine does neither.
    const lanes = laneDefinitions(profile.lanes).filter((lane) => lane.kind === "local");
    if (lanes.length === 0) throw new SetupError("The profile declares no local desktop lane for a trial.");
    if (stopRequested(loops, loopId)) throw new SetupError("The loop was asked to stop before the trial.");
    const ended = new AbortController();
    let output = "";
    let timer: NodeJS.Timeout | undefined;
    // The changed tool gets no key, and only so much time once it runs.
    const start = ((program: string, args: readonly string[], options: object) => {
      timer = setTimeout(() => ended.abort(), timeoutMilliseconds);
      return spawn(program, [...args], { ...options, env: childEnvironment(process.env, secrets) });
    }) as typeof spawn;
    const stops = setInterval(() => {
      if (timer === undefined && stopRequested(loops, loopId)) ended.abort();
    }, stopPollMilliseconds);
    const host = new ProcessHostRunner(
      repositoryRoot, hostLanePool(lanes, localDataFolder(process.env), log, startAgentWithRider, trialPauses(loops.folder(loopId), lanes, log)),
      new CpuPool(profile.cpuPool ?? defaultCpuPoolSize(), processMemoryGate(profile.memory, log)), (text) => {
        output = (output + text).slice(-keptCharacters);
        process.stdout.write(text);
      }, start,
    );
    // Both sides live: the cache holds nothing of a changed tool, and is not to.
    const options = { ...resolveRunOptions(command.arguments, profile, process.env, repositoryRoot), caseFile, cases: [], captures: [], canonicalCache: null };
    try {
      return await runCaptureRunner({
        paths: { ...paths, captureTools: join(tree, "parity", "src", "Parity.Capture", "bin", "Release", "net10.0-windows") }, host, createScratchFolder, options,
        selection: { cases: [caseName], captures: null }, subject: "ability trial", signal: AbortSignal.any([signal, ended.signal]),
      });
    } catch (error) {
      if (signal.aborted || timer === undefined || !(error instanceof SetupError)) throw error;
      const isLate = ended.signal.aborted;
      return { problem: `${isLate ? `The capture tool did not end within ${timeoutMilliseconds / 60_000} minutes.` : error.message}\n${output}`, isLate };
    } finally {
      clearTimeout(timer);
      clearInterval(stops);
    }
  };
}

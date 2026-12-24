// The trial of a new ability on this machine: a changed capture tool drives both real apps on the desktop lanes of the loop.
import { join } from "node:path";
import { CpuPool, defaultCpuPoolSize } from "../host/cpu-pool.js";
import { ProcessHostRunner } from "../host/host-runner.js";
import { processMemoryGate } from "../host/memory-gate.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { controlFilePauses, hostLanePool } from "../lanes/host-lanes.js";
import { laneDefinitions } from "../lanes/lane-settings.js";
import { startAgentWithRider } from "../lanes/rider-dispatch.js";
import { loadProfile, localDataFolder } from "../options/profile.js";
import { resolveRunOptions } from "../options/run-options.js";
import { workflowPaths } from "../paths.js";
import type { TrialRun } from "../self/develop-ability.js";
import { runCaptureRunner } from "../steps/capture-step.js";
import { parseLoopArguments } from "./loop-arguments.js";
import type { LoopPaths } from "./loop-document.js";

/** Runs trials under a loop's options, on its lanes: a lane the loop's control file pauses takes no trial. */
export function hostTrial(repositoryRoot: string, loops: LoopPaths, loopOptions: readonly string[], log: (line: string) => void, signal: AbortSignal): TrialRun {
  return ({ loopId, tree, caseFile, caseName }) => {
    const command = parseLoopArguments([...loopOptions]);
    if (command.kind !== "start") throw new SetupError(`Loop ${loopId} records options that start no loop.`);
    const profile = loadProfile(process.env);
    const paths = workflowPaths(repositoryRoot);
    const lanes = laneDefinitions(profile.lanes);
    const pauses = controlFilePauses(loops.folder(loopId), lanes, log, () => new Date());
    const host = new ProcessHostRunner(
      repositoryRoot, hostLanePool(lanes, localDataFolder(process.env), log, startAgentWithRider, pauses),
      new CpuPool(profile.cpuPool ?? defaultCpuPoolSize(), processMemoryGate(profile.memory, log)), (text) => process.stdout.write(text),
    );
    // Both sides live: the cache holds nothing of a changed tool, and is not to.
    const options = { ...resolveRunOptions(command.arguments, profile, process.env, repositoryRoot), caseFile, cases: [], captures: [], canonicalCache: null };
    return runCaptureRunner({
      paths: { ...paths, captureTools: join(tree, "parity", "src", "Parity.Capture", "bin", "Release", "net10.0-windows") }, host, createScratchFolder, options,
      selection: { cases: [caseName], captures: null }, subject: "ability trial", signal,
    });
  };
}

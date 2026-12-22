// The desktop capture of `npm run eval -- run --capture` on this machine: the capture tools' build, the lanes of the local
// profile, the capture inputs and a capture run with UI trees, as discovery captures its plans.
import { resolveAgentSettings } from "../agents/agent-settings.js";
import { fixtureCaseFile } from "../cases/case-plan.js";
import { recordedCandidateSha256 } from "../diagnosis/candidate-source.js";
import { HostSteps } from "../host-steps.js";
import { CpuPool, defaultCpuPoolSize } from "../host/cpu-pool.js";
import { processMemoryGate } from "../host/memory-gate.js";
import { ProcessHostRunner } from "../host/host-runner.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { hostLanePool } from "../lanes/host-lanes.js";
import { laneDefinitions } from "../lanes/lane-settings.js";
import { startAgentWithRider } from "../lanes/rider-dispatch.js";
import { localDataFolder, type Environment, type Profile } from "../options/profile.js";
import { resolveRunOptions, type RunOptions } from "../options/run-options.js";
import { workflowPaths } from "../paths.js";
import { CaptureStep, readEnvironmentFingerprint, runCaptureRunner } from "../steps/capture-step.js";
import { CompareStep } from "../steps/compare-step.js";
import { changedInputs, fingerprintInputs } from "../steps/input-fingerprints.js";
import { StepStore } from "../steps/step-store.js";
import { captureInputsOf, type CaptureInputs } from "./capture-conditions.js";
import type { CaptureSettings, ScenarioCaptureHost } from "./eval-sample.js";

/** What `run --capture` takes on the command line. */
export type CaptureArguments = { readonly settingsOverlay: string | null; readonly canonicalCache: string | null; readonly liveCanonical: boolean };

/** The capture settings of a run, with the defaults of `npm start`: the profile's overlay and canonical cache. */
export function captureSettingsOf(args: CaptureArguments, profile: Profile, env: Environment, repositoryRoot: string): CaptureSettings {
  const resolved = resolveRunOptions({
    cases: [], captures: [], settingsOverlay: args.settingsOverlay, threshold: null, caseFile: null, canonicalCache: args.canonicalCache, liveCanonical: args.liveCanonical,
    noOcr: true, tessdata: null, only: null, recapture: false, noDiagnosis: true, noRepair: true, noWidening: true, noDiscovery: true, unattended: false, fixChanges: false, goal: null,
  }, profile, env, repositoryRoot);
  return { settingsOverlay: resolved.settingsOverlay, canonicalCache: resolved.canonicalCache, canonicalCacheSource: resolved.canonicalCacheSource };
}

/** The run options of one capture of a case file. */
function runOptionsOf(settings: CaptureSettings, caseFile: string, threshold: number | null, repositoryRoot: string): RunOptions {
  return {
    caseFile, cases: [], captures: [], settingsOverlay: settings.settingsOverlay, threshold, canonicalCache: settings.canonicalCache,
    canonicalCacheSource: settings.canonicalCacheSource, noOcr: true, tessdata: null, only: null, recapture: false, diagnosis: false, agents: resolveAgentSettings(undefined),
    unattended: false, certificates: repositoryRoot, repair: null, widening: false, fixChanges: false, goal: null,
  };
}

/** The host work behind a capture, apart from when it runs. */
export type CaptureDesktop = {
  readonly candidateSha256: () => string | undefined;
  readonly buildTools: (options: RunOptions, signal?: AbortSignal) => Promise<unknown>;
  /** The capture inputs as they are now. */
  readonly inputs: (options: RunOptions, signal?: AbortSignal) => Promise<CaptureInputs>;
  readonly run: (options: RunOptions, cases: readonly string[], signal?: AbortSignal) => Promise<{ readonly status: 0 | 1 | 2; readonly runFolder: string }>;
};

/**
 * A command's captures on a desktop. The capture tools are built before the first reading of the inputs and not again; a failed
 * build is not kept, so the next reading builds again. Readings and captures take turns: each capture reads the inputs and runs
 * before anything else does, and no environment is read while an app of this command runs.
 */
export function scenarioCaptureHost(repositoryRoot: string, desktop: CaptureDesktop): ScenarioCaptureHost {
  let tools: Promise<unknown> | null = null;
  const inputs = async (options: RunOptions, signal: AbortSignal | undefined): Promise<CaptureInputs> => {
    tools ??= desktop.buildTools(options, signal).catch((error: unknown) => {
      tools = null;
      throw error;
    });
    await tools;
    return desktop.inputs(options, signal);
  };
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const turn = last.then(work);
    last = turn.catch(() => undefined);
    return turn;
  };
  return {
    candidateSha256: desktop.candidateSha256,
    inputs: (settings, signal) => inTurn(() => inputs(runOptionsOf(settings, fixtureCaseFile(repositoryRoot), null, repositoryRoot), signal)),
    capture: (request) => inTurn(async () => {
      const options = runOptionsOf(request.settings, request.caseFile, request.threshold, repositoryRoot);
      request.check(await inputs(options, request.signal));
      return desktop.run(options, request.cases, request.signal);
    }),
  };
}

/** The desktop capture through the profile's lanes; nothing is composed or built until it is first asked for. */
export function hostScenarioCapture(repositoryRoot: string, profile: () => Profile, env: Environment, log: (line: string) => void): ScenarioCaptureHost {
  const paths = workflowPaths(repositoryRoot);
  let composed: { readonly host: ProcessHostRunner; readonly steps: HostSteps } | null = null;
  const compose = () => {
    if (composed !== null) return composed;
    const settings = profile();
    const now = () => new Date();
    const lanes = hostLanePool(laneDefinitions(settings.lanes), localDataFolder(env), log, startAgentWithRider);
    const host = new ProcessHostRunner(repositoryRoot, lanes, new CpuPool(settings.cpuPool ?? defaultCpuPoolSize(), processMemoryGate(settings.memory, log)), (text) => process.stdout.write(text));
    const store = new StepStore(paths.steps);
    const steps = new HostSteps(paths, host,
      new CaptureStep({ paths, host, store, log, now, createScratchFolder, changedInputs }),
      new CompareStep({ paths, host, store, log, now, changedInputs }), store, now, createScratchFolder);
    composed = { host, steps };
    return composed;
  };
  return scenarioCaptureHost(repositoryRoot, {
    candidateSha256: () => recordedCandidateSha256(paths),
    // The capture tools only: the candidate is the one npm start built.
    buildTools: (options, signal) => compose().steps.build(options, false, signal),
    inputs: async (options, signal) => {
      const environment = await readEnvironmentFingerprint(paths, compose().host, createScratchFolder, "environment eval capture", signal);
      return captureInputsOf(await fingerprintInputs(paths, options, environment));
    },
    run: (options, cases, signal) => runCaptureRunner({
      paths, host: compose().host, createScratchFolder, options, selection: { cases, captures: null }, subject: "eval capture", uiTrees: true,
      ...(signal === undefined ? {} : { signal }),
    }),
  });
}

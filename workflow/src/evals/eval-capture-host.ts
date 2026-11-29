// The desktop capture of `npm run eval -- run --capture` on this machine: the capture tools' build, the lanes of the local
// profile and a capture run with UI trees, as discovery captures its plans.
import { resolveAgentSettings } from "../agents/agent-settings.js";
import { recordedCandidateSha256 } from "../diagnosis/candidate-source.js";
import { HostSteps } from "../host-steps.js";
import { CpuPool, defaultCpuPoolSize } from "../host/cpu-pool.js";
import { ProcessHostRunner } from "../host/host-runner.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { hostLanePool } from "../lanes/host-lanes.js";
import { laneDefinitions } from "../lanes/lane-settings.js";
import { startAgentWithRider } from "../lanes/rider-dispatch.js";
import { localDataFolder, type Environment, type Profile } from "../options/profile.js";
import { resolveRunOptions, type RunOptions } from "../options/run-options.js";
import { workflowPaths } from "../paths.js";
import { CaptureStep, runCaptureRunner } from "../steps/capture-step.js";
import { CompareStep } from "../steps/compare-step.js";
import { changedInputs } from "../steps/input-fingerprints.js";
import { StepStore } from "../steps/step-store.js";
import type { CaptureSettings, ScenarioCaptureHost } from "./eval-sample.js";

/** What `run --capture` takes on the command line. */
export type CaptureArguments = { readonly settingsOverlay: string | null; readonly canonicalCache: string | null; readonly liveCanonical: boolean };

/** The capture settings of a run, with the defaults of `npm start`: the profile's overlay and canonical cache, and the fixture case file's timings. */
export function captureSettingsOf(args: CaptureArguments, profile: Profile, env: Environment, repositoryRoot: string): CaptureSettings {
  const resolved = resolveRunOptions({
    cases: [], captures: [], settingsOverlay: args.settingsOverlay, threshold: null, caseFile: null, canonicalCache: args.canonicalCache, liveCanonical: args.liveCanonical,
    noOcr: true, tessdata: null, only: null, recapture: false, noDiagnosis: true, noRepair: true, noWidening: true, noDiscovery: true, unattended: false, fixChanges: false,
  }, profile, env, repositoryRoot);
  return { caseFile: resolved.caseFile, settingsOverlay: resolved.settingsOverlay, canonicalCache: resolved.canonicalCache, canonicalCacheSource: resolved.canonicalCacheSource };
}

/** The run options of one capture of a generated case file. */
function runOptionsOf(settings: CaptureSettings, caseFile: string, repositoryRoot: string): RunOptions {
  return {
    caseFile, cases: [], captures: [], settingsOverlay: settings.settingsOverlay, threshold: null, canonicalCache: settings.canonicalCache,
    canonicalCacheSource: settings.canonicalCacheSource, noOcr: true, tessdata: null, only: null, recapture: false, diagnosis: false, agents: resolveAgentSettings(undefined),
    unattended: false, certificates: repositoryRoot, repair: null, widening: false, fixChanges: false,
  };
}

/** The desktop capture through the profile's lanes; nothing is composed or built until the first capture. */
export function hostScenarioCapture(repositoryRoot: string, profile: () => Profile, env: Environment, log: (line: string) => void): ScenarioCaptureHost {
  const paths = workflowPaths(repositoryRoot);
  let composed: { readonly host: ProcessHostRunner; readonly steps: HostSteps; tools: Promise<unknown> | null } | null = null;
  const compose = () => {
    if (composed !== null) return composed;
    const settings = profile();
    const now = () => new Date();
    const lanes = hostLanePool(laneDefinitions(settings.lanes), localDataFolder(env), log, startAgentWithRider);
    const host = new ProcessHostRunner(repositoryRoot, lanes, new CpuPool(settings.cpuPool ?? defaultCpuPoolSize()), (text) => process.stdout.write(text));
    const store = new StepStore(paths.steps);
    const steps = new HostSteps(paths, host,
      new CaptureStep({ paths, host, store, log, now, createScratchFolder, changedInputs }),
      new CompareStep({ paths, host, store, log, now, changedInputs }), store, now, createScratchFolder);
    composed = { host, steps, tools: null };
    return composed;
  };
  return {
    candidateSha256: () => recordedCandidateSha256(paths),
    capture: async (settings, caseFile, cases, signal) => {
      const current = compose();
      const options = runOptionsOf(settings, caseFile, repositoryRoot);
      // The capture tools are built once per command, before the first capture; the candidate is the one npm start built.
      current.tools ??= current.steps.build(options, false, signal);
      await current.tools;
      return runCaptureRunner({
        paths, host: current.host, createScratchFolder, options, selection: { cases, captures: null }, subject: "eval capture", uiTrees: true, ...(signal === undefined ? {} : { signal }),
      });
    },
  };
}

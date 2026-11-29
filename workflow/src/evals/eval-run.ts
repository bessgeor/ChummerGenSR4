import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { jobKinds, type AgentChoice, type JobKind } from "../agents/agent-job.js";
import type { AgentSettings } from "../agents/agent-settings.js";
import type { ContextManifest } from "../diagnosis/context.js";
import { ChallengeOutputSchema, HypothesisOutputSchema, type ChallengeOutput, type HypothesisOutput } from "../diagnosis/job-schemas.js";
import { challengePrompt, hypothesisPrompt, withoutPriors, type PromptPaths } from "../diagnosis/prompts.js";
import { validateChallenge, validateHypothesis } from "../diagnosis/validation.js";
import { SetupError } from "../host/setup-error.js";
import { compiledFoldersIn } from "../compiled-source.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { requireCurrent, tunedPromptVersion, tuningId, type Tuning } from "../tuning/tuning.js";
import { datasetFolders, loadDataset, type DatasetItem, type Partition } from "./dataset.js";
import { loadDiscoveryDataset } from "./discovery-dataset.js";
import { requireCaptureBaselines, requireMeasuredInputs, requireSealedCandidate } from "./scenario-yield.js";
import type { CaptureInputs } from "./capture-conditions.js";
import type { ScenarioContext } from "../discovery/discovery-context.js";
import { discoveryPrompt, runDiscoverySample } from "./discovery-eval-run.js";
import { runEvalSample, verdictText, type EvalJob, type SampleScores } from "./eval-job.js";
import {
  evaluatedJobKinds, failedCaptures, promptVersions, RunSettingsSchema, SampleSchema, type CaptureSettings, type EvalRunDependencies, type EvaluatedJobKind, type RunPartition, type RunSettings,
  type Sample, type SampleContext,
} from "./eval-sample.js";
import { metrics, metricsOfJobKind, metricValue, type Metric } from "./metrics.js";
import { failedScores, scoreChallenge, scoreHypothesis, type Scores } from "./scoring.js";
import { wilsonInterval } from "./statistics.js";

export {
  evaluatedJobKinds, promptVersions, runPartitions, RunSettingsSchema, SampleSchema, type EvaluatedJobKind, type EvalRunDependencies, type RunPartition, type RunSettings, type Sample,
} from "./eval-sample.js";

/** A metric over the items of a run: `count` items have a value, `passes` is the sum of their pass shares over their repetitions. */
export type MetricSummary = { readonly passes: number; readonly count: number; readonly rate: number | null; readonly interval: { low: number; high: number } | null };

export type RunSummary = {
  readonly runId: string;
  readonly jobKind: RunSettings["jobKind"];
  readonly samples: number;
  /** Every metric; those the job kind does not score have no items. */
  readonly metrics: Readonly<Record<Metric, MetricSummary>>;
  readonly failures: { readonly invalid_output: number; readonly refused: number };
  /** The execution outcomes of the plans the run captured; `executionFailed` names the samples whose capture is `execution-failed`. */
  readonly captures: { readonly executed: number; readonly failedPlan: number; readonly executionFailed: readonly string[] };
  readonly modelMs: number;
  readonly costUsd: number;
  readonly unknownCosts: number;
  readonly finishedUtc: string;
};

/** Agent settings that run every job kind with a run's stored choice, pool and executables. */
export function agentSettingsOf(settings: RunSettings): AgentSettings {
  return {
    jobs: Object.fromEntries(jobKinds.map((kind) => [kind, settings.choice])) as Record<JobKind, AgentChoice>, modelPool: settings.modelPool,
    runBudgetMinutes: 0, executables: settings.executables,
  };
}

/** A new eval run's ID: `er-<UTC time>-<8 hex digits>`. */
export function newEvalRunId(now: Date): string {
  return `er-${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "")}-${randomBytes(4).toString("hex")}`;
}

export function runFolders(folder: string) {
  return { settings: join(folder, "run.json"), samples: join(folder, "samples"), sample: (key: string) => join(folder, "samples", `${key}.json`), summary: join(folder, "summary.json") };
}

/** The share of an item's repetitions that pass a metric, by item; items without a value leave out. Repetitions of one item are not independent samples. */
export function itemShares(samples: readonly Sample[], value: (sample: Sample) => boolean | null): Map<string, number> {
  const byItem = new Map<string, boolean[]>();
  for (const sample of samples) {
    const known = value(sample);
    if (known !== null) byItem.set(sample.itemId, [...(byItem.get(sample.itemId) ?? []), known]);
  }
  return new Map([...byItem].map(([itemId, values]) => [itemId, values.filter((known) => known).length / values.length]));
}

function metric(samples: readonly Sample[], value: (sample: Sample) => boolean | null): MetricSummary {
  const shares = [...itemShares(samples, value).values()];
  const passes = shares.reduce((sum, share) => sum + share, 0);
  return { passes, count: shares.length, rate: shares.length === 0 ? null : passes / shares.length, interval: wilsonInterval(passes, shares.length) };
}

export function summarize(runId: string, jobKind: RunSettings["jobKind"], samples: readonly Sample[], finished: Date): RunSummary {
  return {
    runId, jobKind, samples: samples.length,
    metrics: Object.fromEntries(metrics.map((name) => [name, metric(samples, (sample) => metricValue(sample, name))])) as Record<Metric, MetricSummary>,
    failures: { invalid_output: samples.filter((sample) => sample.status === "invalid_output").length, refused: samples.filter((sample) => sample.status === "refused").length },
    captures: {
      executed: samples.filter((sample) => sample.capture?.execution === "executed").length,
      failedPlan: samples.filter((sample) => sample.capture?.execution === "failed-plan").length,
      executionFailed: failedCaptures(samples),
    },
    modelMs: samples.reduce((sum, sample) => sum + sample.durationMs, 0),
    costUsd: samples.reduce((sum, sample) => sum + (sample.costUsd ?? 0), 0),
    unknownCosts: samples.filter((sample) => sample.costUsd === null).length,
    finishedUtc: finished.toISOString(),
  };
}

/** The settings and finished samples of a run folder. */
export function readRun(folder: string): { settings: RunSettings; samples: Sample[] } {
  const paths = runFolders(folder);
  const settings = readDocument(paths.settings, RunSettingsSchema);
  const samples = existsSync(paths.samples)
    ? readdirSync(paths.samples).filter((name) => name.endsWith(".json")).sort().map((name) => readDocument(join(paths.samples, name), SampleSchema))
    : [];
  return { settings, samples };
}

/**
 * Why no tuning step may decide on these runs: a sample whose capture is `execution-failed` is an execution failure, and without a
 * yield its item would drop out of a comparison of yields as if it had never been asked.
 */
export function failedCaptureReasons(runFolderList: readonly string[]): string[] {
  return runFolderList.flatMap((folder) => {
    const { settings, samples } = readRun(folder);
    const failed = failedCaptures(samples);
    return failed.length === 0 ? [] : [`eval run ${settings.runId} has ${failed.length} samples whose capture is execution-failed (${failed.join(", ")}), which --resume does not capture again`];
  });
}

/** The planned samples of a run that have not finished: a run with none missing is complete. */
export function missingSamples(settings: RunSettings, samples: readonly Sample[]): string[] {
  const finished = new Set(samples.map((sample) => sample.key));
  return settings.samples.filter((key) => !finished.has(key));
}

/**
 * A loaded dataset of any evaluated job kind: its identity, its items, how one of its samples runs, the prompt an
 * item's job gets with a configuration, and what an item's answers are scored against.
 */
export type RunnableDataset = {
  readonly jobKind: RunSettings["jobKind"];
  readonly name: string;
  readonly version: number;
  readonly hash: string;
  readonly folder: string;
  /** `partitionKey` is what decides an item's partition (a discrepancy cluster, a discovery target): the same in every dataset that holds the item. */
  readonly items: readonly { readonly itemId: string; readonly partition: Partition; readonly partitionKey: string }[];
  readonly run: (context: SampleContext, itemId: string, repetition: number) => Promise<Sample>;
  /** The prompt with the item's compiled folders, as a job sees it in the given folders. */
  readonly prompt: (itemId: string, folders: Pick<PromptPaths, "contextFolder" | "snapshotFolder">, tuning: Tuning | null) => string;
  readonly reference: (itemId: string) => unknown;
  /** Fails unless a run with `--capture` can capture the items' plans on the built candidate (its SHA-256, or undefined without a build). */
  readonly requireCapture: (itemIds: readonly string[], builtCandidate: string | undefined) => void;
  /** Fails unless the capture inputs are those the items' yields were measured under; asked after `requireCapture` passed. */
  readonly requireCaptureInputs: (itemIds: readonly string[], inputs: CaptureInputs) => void;
};

function diagnosisScores(value: Scores): SampleScores {
  return { prediction: value.prediction, rootCause: value.rootCause, valid: null, reached: null, yield: null, yieldFrom: null, capture: null };
}

/** The prompt of a hypothesis or challenge item's job with a configuration: the one the job is sent and the one a dataset shows. */
function diagnosisPrompt(jobKind: "hypothesis" | "challenge", manifest: ContextManifest, item: DatasetItem, paths: PromptPaths, tuning: Tuning | null): string {
  return jobKind === "hypothesis" ? hypothesisPrompt(withoutPriors(manifest), paths, tuning) : challengePrompt(manifest, item.hypothesis!, paths, tuning);
}

function diagnosisSample(context: SampleContext, item: DatasetItem, manifest: ContextManifest, repetition: number): Promise<Sample> {
  const copies = datasetFolders(context.settings.dataset.folder);
  const sourceCopy = copies.source(item.sourceIdentity);
  const common = {
    itemId: item.itemId, partitionKey: item.clusterId, contextHash: item.contextHash, contextCopy: copies.context(item.contextHash), sourceCopy, contextName: item.clusterId,
    // Runs measure the prompt versions of `promptVersions`, which have no priors section: a context frozen from a thread with fix changes is shown without its priors.
    withoutPriors: true, subject: { kind: "discrepancy-cluster" as const, id: item.clusterId },
    images: (staged: string) => manifest.members.flatMap((member) => [join(staged, member.canonicalCrop), join(staged, member.candidateCrop)]),
    failed: diagnosisScores(failedScores(item)), describe: (value: SampleScores) => `prediction ${verdictText(value.prediction)}, root cause ${verdictText(value.rootCause)}`,
  };
  if (context.settings.jobKind === "hypothesis") {
    const job: EvalJob<HypothesisOutput> = {
      ...common, prompt: (paths) => diagnosisPrompt("hypothesis", manifest, item, paths, context.settings.tuning), schema: HypothesisOutputSchema,
      validate: (output) => validateHypothesis(output, manifest, sourceCopy), score: (output) => diagnosisScores(scoreHypothesis(output, item)),
    };
    return runEvalSample(context, job, repetition);
  }
  const job: EvalJob<ChallengeOutput> = {
    ...common, prompt: (paths) => diagnosisPrompt("challenge", manifest, item, paths, context.settings.tuning), schema: ChallengeOutputSchema,
    validate: (output) => validateChallenge(output, item.hypothesis!, manifest, sourceCopy), score: (output) => diagnosisScores(scoreChallenge(output, item)),
  };
  return runEvalSample(context, job, repetition);
}

/** Loads a dataset of any job kind, verifying its hash and copies. */
export async function loadRunnable(folder: string): Promise<RunnableDataset> {
  const jobKind = datasetJobKind(folder);
  if (jobKind === "rank" || jobKind === "scenario") {
    const { dataset, contexts } = await loadDiscoveryDataset(folder);
    const item = (itemId: string) => dataset.items.find((entry) => entry.itemId === itemId)!;
    return {
      jobKind: dataset.jobKind, name: dataset.name, version: dataset.version, hash: dataset.datasetHash, folder,
      items: dataset.items.map((entry) => ({ itemId: entry.itemId, partition: entry.partition, partitionKey: entry.key })),
      run: (context, itemId, repetition) => runDiscoverySample(context, item(itemId), contexts.get(itemId)!, repetition),
      prompt: (itemId, folders, tuning) => discoveryPrompt(contexts.get(itemId)!, { ...folders, compiledFolders: compiledFoldersIn(datasetFolders(folder).source(item(itemId).sourceIdentity)) }, tuning),
      reference: (itemId) => ({ gold: item(itemId).gold }),
      requireCapture: (itemIds, builtCandidate) => {
        if (dataset.jobKind !== "scenario") throw new SetupError(`--capture captures scenario plans, and ${folder} is a ${dataset.jobKind} dataset.`);
        requireCaptureBaselines(itemIds.map(item), folder);
        requireSealedCandidate(itemIds.map((itemId) => ({ itemId, context: contexts.get(itemId) as ScenarioContext })), builtCandidate);
      },
      requireCaptureInputs: (itemIds, inputs) => requireMeasuredInputs(itemIds.map(item), inputs),
    };
  }
  const { dataset, manifests } = await loadDataset(folder);
  const item = (itemId: string) => dataset.items.find((entry) => entry.itemId === itemId)!;
  return {
    jobKind: dataset.jobKind, name: dataset.name, version: dataset.version, hash: dataset.datasetHash, folder,
    items: dataset.items.map((entry) => ({ itemId: entry.itemId, partition: entry.partition, partitionKey: entry.clusterId })),
    run: (context, itemId, repetition) => diagnosisSample(context, item(itemId), manifests.get(itemId)!, repetition),
    prompt: (itemId, folders, tuning) => {
      const paths = { ...folders, compiledFolders: compiledFoldersIn(datasetFolders(folder).source(item(itemId).sourceIdentity)) };
      return diagnosisPrompt(dataset.jobKind, manifests.get(itemId)!, item(itemId), paths, tuning);
    },
    reference: (itemId) => ({ observations: item(itemId).observations, gold: item(itemId).gold }),
    requireCapture: () => {
      throw new SetupError(`--capture captures scenario plans, and ${folder} is a ${dataset.jobKind} dataset.`);
    },
    requireCaptureInputs: () => {
      throw new SetupError(`--capture captures scenario plans, and ${folder} is a ${dataset.jobKind} dataset.`);
    },
  };
}

/** How a run starts: `tuning` is the configuration it measures, or null for the code's prompt. */
export type StartRun = {
  readonly datasetFolder: string; readonly partition: RunPartition; readonly repeat: number; readonly name: string | null; readonly settings: AgentSettings;
  readonly tuning: Tuning | null;
  /** With `--capture`, how changed scenario plans are captured; null or absent without it. */
  readonly capture?: CaptureSettings | null;
};

/** The job kind of a dataset folder, read before the dataset is loaded. */
export function datasetJobKind(folder: string): EvaluatedJobKind {
  return readDocument(join(folder, "dataset.json"), z.looseObject({ jobKind: z.enum(evaluatedJobKinds) })).jobKind;
}

/** Starts an eval run of the dataset's job kind with the given agent settings, and runs every sample. */
export async function startEvalRun(dependencies: EvalRunDependencies, start: StartRun): Promise<{ folder: string; summary: RunSummary }> {
  const dataset = await loadRunnable(start.datasetFolder);
  if (start.tuning !== null) {
    if (start.tuning.jobKind !== dataset.jobKind) throw new SetupError(`The tuning configuration ${tuningId(start.tuning)} is for ${start.tuning.jobKind}, the dataset for ${dataset.jobKind}.`);
    requireCurrent(start.tuning, `The tuning configuration ${tuningId(start.tuning)}`);
  }
  const items = dataset.items.filter((item) => start.partition === "all" || item.partition === start.partition);
  if (items.length === 0) throw new SetupError(`The dataset ${start.datasetFolder} has no item in the ${start.partition} partition.`);
  if ((start.capture ?? null) !== null) await requireCaptureReady(dependencies, dataset, items.map((item) => item.itemId), start.capture!);
  const runId = dependencies.newRunId();
  const folder = join(dependencies.runsFolder, runId);
  const settings = RunSettingsSchema.parse({
    schemaVersion: 1, runId, name: start.name, dataset: { folder: start.datasetFolder, name: dataset.name, version: dataset.version, hash: dataset.hash },
    jobKind: dataset.jobKind, partition: start.partition, repeat: start.repeat, choice: start.settings.jobs[dataset.jobKind],
    promptVersion: tunedPromptVersion(promptVersions[dataset.jobKind], start.tuning), tuning: start.tuning, modelPool: start.settings.modelPool, executables: start.settings.executables,
    samples: items.flatMap((item) => Array.from({ length: start.repeat }, (_, index) => `${item.itemId}-${index + 1}`)),
    startedUtc: dependencies.now().toISOString(), capture: start.capture ?? null,
  });
  mkdirSync(runFolders(folder).samples, { recursive: true });
  writeDocument(runFolders(folder).settings, settings);
  return { folder, summary: await runSamples(dependencies, folder, settings, dataset) };
}

/**
 * Fails unless a run with `--capture` has the desktop capture, a scenario dataset whose items can be captured on the built candidate,
 * capture tools that build and the capture inputs the items' yields were measured under; checked before any job starts, and before
 * a holdout records its exposure.
 */
export async function requireCaptureReady(
  dependencies: Pick<EvalRunDependencies, "scenarioCapture" | "signal">, dataset: RunnableDataset, itemIds: readonly string[], capture: CaptureSettings,
): Promise<void> {
  const host = dependencies.scenarioCapture;
  if (host === undefined) throw new SetupError("--capture needs the desktop capture, which this command does not have.");
  dataset.requireCapture(itemIds, host.candidateSha256());
  dataset.requireCaptureInputs(itemIds, await host.inputs(capture, dependencies.signal));
}

/** Continues a run with its stored settings: only the samples without a file run. */
export async function resumeEvalRun(dependencies: EvalRunDependencies, runId: string): Promise<{ folder: string; summary: RunSummary }> {
  const folder = join(dependencies.runsFolder, runId);
  if (!existsSync(runFolders(folder).settings)) throw new SetupError(`There is no eval run ${runId} in ${dependencies.runsFolder}.`);
  const { settings } = readRun(folder);
  if (settings.tuning !== null) requireCurrent(settings.tuning, `Eval run ${runId}`);
  const current = tunedPromptVersion(promptVersions[settings.jobKind], settings.tuning);
  if (settings.promptVersion !== current) {
    throw new SetupError(`Eval run ${runId} used prompt ${settings.promptVersion}; the code now has ${current}. Start a new run.`);
  }
  const dataset = await loadRunnable(settings.dataset.folder);
  if (dataset.hash !== settings.dataset.hash) throw new SetupError(`The dataset ${settings.dataset.folder} is not the one eval run ${runId} started with.`);
  // Only the missing samples can still capture: a run with none missing is concluded whatever the capture inputs are now.
  const missing = settings.samples.filter((key) => !existsSync(runFolders(folder).sample(key)));
  if (settings.capture !== null && missing.length > 0) {
    await requireCaptureReady(dependencies, dataset, [...new Set(missing.map((key) => key.slice(0, key.lastIndexOf("-"))))], settings.capture);
  }
  return { folder, summary: await runSamples(dependencies, folder, settings, dataset) };
}

async function runSamples(dependencies: EvalRunDependencies, folder: string, settings: RunSettings, dataset: RunnableDataset): Promise<RunSummary> {
  const paths = runFolders(folder);
  const missing = settings.samples.filter((key) => !existsSync(paths.sample(key)));
  dependencies.log(`Eval run ${settings.runId}: ${settings.jobKind} on ${dataset.name} v${dataset.version} (${settings.partition}), ${settings.choice.provider} `
    + `(${settings.choice.model ?? "default model"}, effort ${settings.choice.effort}); ${missing.length} of ${settings.samples.length} samples to run.`);
  const runner = dependencies.agents(agentSettingsOf(settings));
  // An infra failure stops the jobs still running beside it before the run ends.
  const stop = new AbortController();
  const stopOnSignal = () => stop.abort();
  let firstError: unknown = undefined;
  dependencies.signal?.addEventListener("abort", stopOnSignal, { once: true });
  if (dependencies.signal?.aborted === true) throw new SetupError(`Eval run ${settings.runId} was stopped before its jobs started.`);
  const context: SampleContext = { dependencies, runner, settings, signal: stop.signal };
  const outcomes = await Promise.allSettled(missing.map(async (key) => {
    try {
      const separator = key.lastIndexOf("-");
      const itemId = key.slice(0, separator);
      if (!dataset.items.some((entry) => entry.itemId === itemId)) throw new SetupError(`Eval run ${settings.runId} names sample ${key}, whose item the dataset does not have.`);
      const sample = await dataset.run(context, itemId, Number(key.slice(separator + 1)));
      writeDocument(paths.sample(key), sample);
    } catch (error) {
      firstError ??= error;
      stop.abort();
      throw error;
    }
  }));
  dependencies.signal?.removeEventListener("abort", stopOnSignal);
  if (outcomes.some((outcome) => outcome.status === "rejected")) throw firstError;
  const { samples } = readRun(folder);
  const summary = summarize(settings.runId, settings.jobKind, samples, dependencies.now());
  writeDocument(paths.summary, summary);
  return summary;
}

const metricNames: Readonly<Record<Metric, string>> = { prediction: "prediction", rootCause: "root cause", valid: "valid", reached: "reached", yield: "yield above 0" };

/** The captured plans' execution outcomes, apart from the metrics; nothing for a run that captured none. */
function captureLines(captures: RunSummary["captures"]): string[] {
  const failed = captures.executionFailed;
  if (captures.executed + captures.failedPlan + failed.length === 0) return [];
  return [
    `  captures: ${captures.executed} executed, ${captures.failedPlan} failed-plan, ${failed.length} execution-failed`
      + (failed.length === 0 ? "" : ` (execution failures, no yield: ${failed.join(", ")})`),
  ];
}

/** Summary lines of a finished run: the metrics its job kind scores. */
export function summaryLines(summary: RunSummary): string[] {
  const line = (name: string, value: MetricSummary) => `  ${name}: ${Number.isInteger(value.passes) ? value.passes : value.passes.toFixed(2)}/${value.count} items`
    + (value.rate === null ? " (no samples)" : ` = ${value.rate.toFixed(3)}, 95% Wilson [${value.interval!.low.toFixed(3)}, ${value.interval!.high.toFixed(3)}]`);
  return [
    `Eval run ${summary.runId}: ${summary.samples} samples.`,
    ...metricsOfJobKind[summary.jobKind].map((name) => line(metricNames[name], summary.metrics[name])),
    ...captureLines(summary.captures),
    `  failures: invalid_output ${summary.failures.invalid_output}, refused ${summary.failures.refused}; model time ${(summary.modelMs / 1000).toFixed(1)} s; `
      + `cost ${summary.costUsd.toFixed(4)} USD (${summary.unknownCosts} samples without a reported cost)`,
  ];
}

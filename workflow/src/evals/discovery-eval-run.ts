import { join } from "node:path";
import type { RankContext, ScenarioContext } from "../discovery/discovery-context.js";
import { readLabels } from "../discovery/discovery-context.js";
import { readPlanVocabulary } from "../discovery/plan-vocabulary.js";
import { RankOutputSchema, ScenarioOutputSchema, type RankOutput, type ScenarioOutput } from "../discovery/job-schemas.js";
import { rankPrompt, scenarioPrompt } from "../discovery/prompts.js";
import { validateRank, validateScenario } from "../discovery/validation.js";
import { SetupError } from "../host/setup-error.js";
import { datasetFolders } from "./dataset.js";
import type { DiscoveryDatasetItem } from "./discovery-dataset.js";
import { failedDiscoveryScores, scoreRank, scoreScenario, type DiscoveryScores } from "./discovery-scoring.js";
import type { PromptPaths } from "../diagnosis/prompts.js";
import type { Tuning } from "../tuning/tuning.js";
import { runEvalSample, verdictText, type EvalJob, type SampleScores } from "./eval-job.js";
import type { Sample, SampleContext } from "./eval-sample.js";
import { captureYield, recordedYield } from "./scenario-yield.js";

type YieldScores = Pick<SampleScores, "yield" | "yieldFrom" | "capture">;

const noYield: YieldScores = { yield: null, yieldFrom: null, capture: null };
/** What an abstention, an invalid plan and a failed job yield. */
const answerYield: YieldScores = { yield: 0, yieldFrom: "answer", capture: null };

function scores(value: DiscoveryScores, yieldScores: YieldScores = noYield): SampleScores {
  return { prediction: null, rootCause: null, valid: value.valid, reached: value.reached, ...yieldScores };
}

function describeRank(value: SampleScores): string {
  return `valid ${verdictText(value.valid)}, reached ${verdictText(value.reached)}`;
}

function describeScenario(value: SampleScores): string {
  return `${describeRank(value)}, ${value.yield === null ? "no yield" : `yield ${value.yield} (from the ${value.yieldFrom})`}`;
}

/** The prompt of a rank or scenario item's job with a configuration. */
export function discoveryPrompt(frozen: RankContext | ScenarioContext, paths: PromptPaths, tuning: Tuning | null): string {
  return frozen.kind === "rank" ? rankPrompt(frozen, paths, tuning) : scenarioPrompt(frozen, paths, tuning);
}

/**
 * A scenario answer's yield without a capture: 0 for an abstention and an invalid plan, the recorded yield for a plan with the
 * same fixture case and actions as a recorded one, and none for any other plan.
 */
function answerYieldOf(output: ScenarioOutput, valid: boolean | null, item: DiscoveryDatasetItem): YieldScores {
  if (output.plan === null || valid !== true) return answerYield;
  const recorded = recordedYield(output.plan, item);
  return recorded === null ? noYield : { yield: recorded, yieldFrom: "record", capture: null };
}

/**
 * Runs one sample of a rank or scenario item: the current prompt on the frozen context, scored by `valid` and `reached`, and a
 * scenario also by `yield`. In a run with `--capture`, a valid plan without a recorded yield is captured on the desktop lane.
 */
export async function runDiscoverySample(context: SampleContext, item: DiscoveryDatasetItem, frozen: RankContext | ScenarioContext, repetition: number): Promise<Sample> {
  const copies = datasetFolders(context.settings.dataset.folder);
  const common = {
    itemId: item.itemId, partitionKey: item.key, contextHash: item.contextHash, contextCopy: copies.context(item.contextHash), sourceCopy: copies.source(item.sourceIdentity),
    contextName: "context", withoutPriors: false, images: () => [],
  };
  if (frozen.kind === "rank") {
    const job: EvalJob<RankOutput> = {
      ...common, subject: { kind: "discovery-thread", id: item.key }, prompt: (paths) => discoveryPrompt(frozen, paths, context.settings.tuning), schema: RankOutputSchema,
      validate: (output) => validateRank(output, frozen), score: (output) => scores(scoreRank(output, item, frozen.attempts)),
      failed: scores(failedDiscoveryScores(item)), describe: describeRank,
    };
    return runEvalSample(context, job, repetition);
  }
  const labels = readLabels(copies.context(item.contextHash), frozen);
  const vocabulary = readPlanVocabulary(copies.context(item.contextHash), frozen);
  const job: EvalJob<ScenarioOutput> = {
    ...common, subject: { kind: "discovery-target", id: item.key }, prompt: (paths) => discoveryPrompt(frozen, paths, context.settings.tuning), schema: ScenarioOutputSchema,
    validate: (output) => validateScenario(output, frozen),
    score: (output) => {
      const scored = scoreScenario(output, item, frozen, labels, vocabulary);
      return scores(scored, answerYieldOf(output, scored.valid, item));
    },
    failed: scores(failedDiscoveryScores(item), answerYield), describe: describeScenario,
  };
  const sample = await runEvalSample(context, job, repetition);
  const { settings, dependencies } = context;
  if (settings.capture === null || sample.status !== "succeeded" || sample.yieldFrom !== null) return sample;
  const host = dependencies.scenarioCapture;
  if (host === undefined) throw new SetupError(`Eval run ${settings.runId} captures its plans, but this command has no desktop capture.`);
  const plan = ScenarioOutputSchema.parse(sample.output).plan!;
  const captured = await captureYield({
    host, settings: settings.capture, datasetFolder: settings.dataset.folder, item, context: frozen, plan, signal: context.signal,
    folder: join(dependencies.runsFolder, settings.runId, "captures", sample.recordId.split("/").slice(1).join("-")),
  });
  const label = `${settings.jobKind} ${item.itemId}#${repetition}`;
  const { runFolder, execution, failures } = captured;
  dependencies.log(captured.yield === null
    ? `${label}: execution failure: the capture ${runFolder} is ${execution}, so the sample has no yield: ${failures.join("; ")}`
    : `${label}: captured in ${runFolder} (${execution}), yield ${captured.yield}.`);
  return { ...sample, yield: captured.yield, yieldFrom: captured.yield === null ? null : "capture", capture: { runFolder, execution, failures: [...failures] } };
}

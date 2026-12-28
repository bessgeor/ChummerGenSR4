import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { CaptureResultsSchema } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { ExecutionCoverageSchema } from "../../../contracts/generated/typescript/parity-execution-coverage.js";
import { planCases, readCaseFile } from "../cases/case-plan.js";
import { captureInputsOf } from "../evals/capture-conditions.js";
import { setLabels, type DiscoveryLabel, type DiscoveryOutcome } from "../evals/eval-record.js";
import { SetupError } from "../host/setup-error.js";
import type { RunOptions } from "../options/run-options.js";
import { readRunObservation } from "../inventory/run-observations.js";
import { requireCoveredCases } from "../steps/capture-step.js";
import type { InputFingerprints } from "../steps/input-fingerprints.js";
import { readDocument } from "../steps/read-document.js";
import type { AttemptOutcome } from "./attempts-document.js";
import { attemptsFor, feasibleUntried, recordAttempts, updateAttempts } from "./attempts.js";
import type { DiscoveryPaths } from "./discovery-paths.js";
import { captureOptions, fixtureCases, readBaseline } from "./discovery-service.js";
import type { DiscoveryStateValue, Execution, Registered, ScenarioJob } from "./discovery-state.js";
import { scenarioActions } from "./plan-validator.js";
import { isProven, proveScenarios, scenarioYield, type ScenarioProof } from "./proof.js";
import { rankVerdictPaths, recordRankVerdicts, type RankVerdict } from "./rank-verdicts.js";
import type { RegistryEntry } from "./registry-document.js";
import { admit, emptyRegistry, provedFor, readRegistry, removeRegistry, writeRegistry, type RegistryPaths } from "./registry.js";
import { actionsSha256, fixtureReference, writeScenarioCaseFile } from "./scenario-cases.js";
import { isCovered, TargetsDocumentSchema, type TargetsDocument } from "./targets.js";

export type ScenarioRunDependencies = {
  readonly repositoryRoot: string;
  readonly folders: DiscoveryPaths;
  /** The scenario registry and its case file. */
  readonly registry: RegistryPaths;
  /** Runs the capture runner on the desktop lane for the named cases of the options' case file, with UI trees. */
  readonly capture: (options: RunOptions, cases: readonly string[], signal?: AbortSignal) => Promise<{ readonly status: 0 | 1 | 2; readonly runFolder: string }>;
  /** The capture runner's fingerprint of the machine and app environment now. */
  readonly environment: (signal?: AbortSignal) => Promise<string>;
  /** The capture inputs that changed since the thread's fingerprints were taken. */
  readonly changedInputs: (options: RunOptions, fingerprints: InputFingerprints) => Promise<readonly string[]>;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

/** The scenarios whose plans passed validation, in selection order. */
export function validScenarios(state: Pick<DiscoveryStateValue, "scenarios">): ScenarioJob[] {
  return Object.values(state.scenarios).filter((job) => job.validation !== null && job.validation.length === 0 && job.case !== null).sort((left, right) => left.index - right.index);
}

/** The label outcome of a scenario job that answered, or null for one that failed or never ran. */
export function scenarioOutcome(job: ScenarioJob, proof: ScenarioProof | undefined): Exclude<DiscoveryOutcome, "untested"> | null {
  if (job.status !== "done" || job.answer === null) return null;
  if (job.answer.output.outcome === "abstain") return "abstained";
  if (job.validation !== null && job.validation.length > 0) return "invalid-plan";
  if (proof === undefined) return null;
  if (proof.execution !== "executed") return proof.execution;
  return isProven(proof) ? "proven" : "not-proven";
}

/**
 * What a target's scenario job comes to in the attempts file, or null when the budget left it unstarted: a job that ran is an
 * attempt, also one that failed without an answer.
 */
export function attemptOutcome(job: ScenarioJob, proof: ScenarioProof | undefined, admitted: readonly string[]): AttemptOutcome | null {
  if (job.status === "failed") return "job-failed";
  const outcome = scenarioOutcome(job, proof);
  if (outcome === null) {
    if (job.status === "done" && job.validation !== null && job.validation.length === 0) throw new Error(`The valid plan of target ${job.targetId} has no proof.`);
    return null;
  }
  if (outcome === "proven" || outcome === "not-proven") return admitted.includes(job.case!) ? "admitted" : "no-new-proof";
  return outcome;
}

/** Runs the valid scenarios, proves what their trees show, admits them to the registry and labels the jobs' records. */
export class ScenarioRun {
  constructor(private readonly dependencies: ScenarioRunDependencies) {}

  /** One capture run of every valid scenario, from a case file generated in the thread folder. */
  async execute(state: DiscoveryStateValue, signal?: AbortSignal): Promise<Execution> {
    const { prepared } = state;
    if (prepared === null || prepared.fingerprints === null) throw new Error("The scenario run started before discovery was prepared.");
    const folders = this.dependencies.folders.thread(state.threadId);
    const fixtures = fixtureCases(state.options.caseFile, prepared.caseFileSha256);
    const valid = validScenarios(state);
    writeScenarioCaseFile(folders.cases, readCaseFile(state.options.caseFile), valid.map((job) => {
      const plan = job.answer!.output.plan!;
      const fixture = fixtures.find((item) => item.name === plan.case)!;
      return { fixturePath: fixture.fixturePath, mode: fixture.mode, scenario: job.scenario!, actions: scenarioActions(plan) };
    }));
    const names = valid.map((job) => job.case!);
    const planned = planCases(folders.cases, [], []).cases.map((item) => item.name);
    if (planned.join("\n") !== names.join("\n")) throw new SetupError(`The generated case file ${folders.cases} plans ${planned.join(", ")}, not ${names.join(", ")}.`);
    const changed = await this.dependencies.changedInputs(captureOptions(state.options), prepared.fingerprints);
    if (changed.length > 0) throw new SetupError(`Inputs changed since the thread started (${changed.join(", ")}); start a new thread.`);
    // The pixels depend on the screens, scale and Windows settings: a run under another environment would compare other things.
    if (await this.dependencies.environment(signal) !== prepared.fingerprints.environment) {
      throw new SetupError("The capture environment (screens, scale, Windows colour or text settings, the app's options) changed since the thread started; start a new thread.");
    }
    this.dependencies.log(`Discovery capture: ${names.length} scenarios in one run.`);
    const { status, runFolder } = await this.dependencies.capture(captureOptions(state.options, folders.cases), names, signal);
    requireCoveredCases("discovery capture", runFolder, names);
    const captured = readRunObservation(runFolder).candidateSha256;
    if (captured !== prepared.candidateSha256) {
      throw new SetupError(`The discovery capture run ${runFolder} captured the candidate ${captured.slice(0, 12)}, not the built one (${prepared.candidateSha256.slice(0, 12)}); run npm start again.`);
    }
    const coverage = readDocument(join(runFolder, "coverage.json"), ExecutionCoverageSchema);
    const results = readDocument(join(runFolder, "results.json"), CaptureResultsSchema);
    return {
      runFolder, runId: coverage.runId, status, coverageValid: coverage.valid, invalidReasons: coverage.invalidReasons, failures: coverage.totals.failures,
      rows: { passed: results.results.filter((row) => row.passed).length, failed: results.results.filter((row) => !row.passed).length }, cases: names,
    };
  }

  /** Proves each executed scenario's coverage, admits what proved something or, unless `provenOnly` is set, differs, and sets the `discovery` labels. */
  async register(state: DiscoveryStateValue, store: BaseStore): Promise<Registered> {
    const { prepared } = state;
    if (prepared === null || prepared.fingerprints === null) throw new Error("Registration ran before discovery was prepared.");
    const root = this.dependencies.repositoryRoot;
    const paths = this.dependencies.registry;
    const stored = readRegistry(paths) ?? emptyRegistry(readCaseFile(state.options.caseFile));
    // A register step that runs again after an interruption finds its own admissions: they neither count as earlier proofs nor as duplicates.
    const registry = { ...stored, entries: stored.entries.filter((entry) => entry.provenance.thread !== state.threadId) };
    const proofs: Record<string, ScenarioProof> = {};
    let manifestPath: string | null = null;
    const valid = validScenarios(state);
    const fixtures = fixtureCases(state.options.caseFile, prepared.caseFileSha256);
    // What the registry had proved for this source before this thread: a scenario's yield counts only what lies outside it.
    const proved = provedFor(registry, prepared.sourceSha256);
    const fixtureOf = (job: ScenarioJob) => fixtures.find((item) => item.name === job.answer!.output.plan!.case)!;
    if (state.execution !== null) {
      const baseline = readBaseline(prepared.baselineFolder, root, prepared.baselineDigest);
      const proven = proveScenarios({
        runFolder: state.execution.runFolder, inventory: baseline.inventory, scope: baseline.scope, baseline: baseline.manifest,
        provedControls: proved.controls, provedInteractions: proved.interactions, provedTooltips: proved.tooltips,
        scenarios: valid.map((job) => ({ name: job.case!, mode: fixtureOf(job).mode, captures: captureNamesOf(job) })),
      });
      manifestPath = join(this.dependencies.folders.thread(state.threadId).inventory, "coverage-manifest.json");
      mkdirSync(dirname(manifestPath), { recursive: true });
      writeFileSync(manifestPath, `${JSON.stringify(proven.manifest, null, 2)}\n`);
      for (const proof of proven.proofs) proofs[proof.case] = proof;
    }
    const admittedUtc = this.dependencies.now().toISOString();
    const candidates = valid.flatMap((job): RegistryEntry[] => {
      const proof = proofs[job.case!];
      if (proof === undefined || proof.execution !== "executed" || (!isProven(proof) && (state.options.provenOnly === true || proof.visual?.outcome !== "finding"))) return [];
      const plan = job.answer!.output.plan!;
      const fixture = fixtureOf(job);
      const actions = scenarioActions(plan);
      return [{
        case: job.case!, fixtureCase: plan.case, mode: fixture.mode, scenario: job.scenario!, fixture: fixtureReference(dirname(paths.caseFile), fixture.fixturePath), actions,
        actionsSha256: actionsSha256(plan.case, actions), target: job.targetId, sourceSha256: prepared.sourceSha256,
        proofs: {
          controls: [...proof.proofs.controls], interactions: [...proof.proofs.interactions],
          ...(proof.proofs.tooltips === undefined ? {} : { tooltips: [...proof.proofs.tooltips] }),
        },
        visual: { outcome: proof.visual!.outcome, differing: [...proof.visual!.differing] },
        // The record of the job that judged the target: of an earlier rank when its verdict was carried over.
        provenance: { thread: state.threadId, runId: state.execution!.runId, records: [prepared.carried?.[job.targetId]?.recordId ?? state.rankJob.answer!.recordId, job.answer!.recordId] }, admittedUtc,
      }];
    });
    const admission = admit(registry, candidates);
    if (admission.registry.entries.length === 0 && stored.entries.length > 0) {
      // Only this thread's own earlier admissions were stored, and this pass admits none of them again: a case file needs a character.
      removeRegistry(paths);
    } else if (admission.admitted.length > 0 || admission.registry.entries.length !== stored.entries.length) writeRegistry(paths, admission.registry);
    const attempts = Object.values(state.scenarios).sort((left, right) => left.index - right.index).flatMap((job) => {
      const outcome = attemptOutcome(job, job.case === null ? undefined : proofs[job.case], admission.admitted);
      return outcome === null ? [] : [{ target: job.targetId, outcome }];
    });
    const recorded = updateAttempts(paths, (document) => recordAttempts(document, prepared.sourceSha256, state.threadId, attempts, admittedUtc));
    const rankings = state.rankJob.answer?.output.rankings ?? [];
    this.keepVerdicts(state, admittedUtc);
    const after = attemptsFor(recorded, prepared.sourceSha256);
    const timings = readCaseFile(state.options.caseFile);
    await this.label(state, store, proofs, {
      provedBefore: {
        controls: [...proved.controls].sort(), interactions: [...proved.interactions].sort(),
        ...(proved.tooltips.size > 0 ? { tooltips: [...proved.tooltips].sort() } : {}),
      },
      measuredUnder: {
        baseline: { ...prepared.baselineDigest }, inputs: captureInputsOf(prepared.fingerprints), startupDelaySeconds: timings.startupDelaySeconds,
        settleMilliseconds: timings.settleMilliseconds, threshold: state.options.threshold,
      },
    }, admittedUtc);
    return {
      proofs, admitted: admission.admitted, duplicates: admission.duplicates, manifestPath, registryEntries: admission.registry.entries.length,
      attempts: {
        path: paths.attempts, feasibleUntried: feasibleUntried(rankings, after),
        tried: rankings.filter((ranking) => ranking.feasibility !== "infeasible" && (after[ranking.targetId]?.length ?? 0) > 0).map((ranking) => ranking.targetId).sort(),
        infeasible: rankings.filter((ranking) => ranking.feasibility === "infeasible").map((ranking) => ranking.targetId).sort(),
      },
      ...(prepared.coveredTargets === undefined ? {} : { coveredTargets: coveredAfter(prepared.targetsPath, prepared.coveredTargets, provedFor(admission.registry, prepared.sourceSha256)) }),
    };
  }

  /** Stores what this thread's rank judged, for later discoveries to carry over while its key stays the same. */
  private keepVerdicts(state: DiscoveryStateValue, judgedUtc: string): void {
    const keys = state.prepared?.rankKeys;
    const answer = state.rankJob.answer;
    if (keys === undefined || answer === null) return;
    const verdicts = Object.fromEntries(answer.output.rankings.flatMap((ranking): [string, RankVerdict][] => {
      const key = keys[ranking.targetId];
      return key === undefined ? [] : [[ranking.targetId, { key, ranking, recordId: answer.recordId, thread: state.threadId, judgedUtc }]];
    }));
    if (Object.keys(verdicts).length > 0) recordRankVerdicts(rankVerdictPaths(this.dependencies.folders), verdicts);
  }

  private async label(
    state: DiscoveryStateValue, store: BaseStore, proofs: Readonly<Record<string, ScenarioProof>>, measured: Pick<DiscoveryLabel, "provedBefore" | "measuredUnder">,
    labelledUtc: string,
  ): Promise<void> {
    // What the thread's rank record is measured by: the outcomes of the targets it judged, not of carried ones.
    const outcomes: DiscoveryOutcome[] = [];
    for (const job of Object.values(state.scenarios)) {
      const proof = job.case === null ? undefined : proofs[job.case];
      const outcome = scenarioOutcome(job, proof);
      if (outcome === null) continue;
      if (state.prepared?.carried?.[job.targetId] === undefined) outcomes.push(outcome);
      const differing = proof?.execution === "executed" ? proof.visual!.differing.length : null;
      await setLabels(store, { jobKind: "scenario", recordId: job.answer!.recordId }, { discovery: { outcome, differing, yield: scenarioYield(proof), ...measured, labelledUtc } });
    }
    // An answer of carried verdicts alone names an earlier thread's record, whose label stays as that thread set it.
    if (state.rankJob.answer === null || !state.rankJob.records.includes(state.rankJob.answer.recordId)) return;
    const executed = outcomes.filter((outcome) => outcome === "proven" || outcome === "not-proven");
    const rank: DiscoveryOutcome = outcomes.includes("proven") ? "proven" : executed.length > 0 ? "not-proven" : "untested";
    await setLabels(store, { jobKind: "rank", recordId: state.rankJob.answer.recordId }, { discovery: { outcome: rank, differing: null, yield: null, provedBefore: null, measuredUnder: null, labelledUtc } });
  }
}

/** The targets covered before the discovery and those of its targets document that the registry's proofs now leave nothing of. */
function coveredAfter(targetsPath: string, before: readonly string[], proved: ReturnType<typeof provedFor>): string[] {
  const targets = readDocument(targetsPath, TargetsDocumentSchema) as TargetsDocument;
  return [...before, ...targets.targets.filter((target) => isCovered(target, proved)).map((target) => target.id)].sort();
}

function captureNamesOf(job: ScenarioJob): string[] {
  return job.answer!.output.plan!.actions.filter((action) => action.type === "capture").map((action) => action.name!);
}

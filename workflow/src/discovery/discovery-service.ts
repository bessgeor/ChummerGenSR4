import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import { caseName, planCases, type PlannedCase } from "../cases/case-plan.js";
import { recordedCandidateSha256, recordedCandidateSource, requireRecordedSource, requireSameSource } from "../diagnosis/candidate-source.js";
import { compiledSourceIdentity, compiledSourcePaths, createSourceSnapshot, type Git } from "../diagnosis/source-snapshot.js";
import { fixArchiveOf, fixesRootOf } from "../fixes/fix-archiver.js";
import { readArchivedFixes } from "../fixes/retrieval.js";
import { SetupError } from "../host/setup-error.js";
import { CoverageManifestSchema, type CoverageManifest } from "../inventory/coverage-manifest-document.js";
import { defaultScopeFile } from "../inventory/inventory-service.js";
import { readScope, type Scope } from "../inventory/scope.js";
import { SourceInventorySchema, type SourceInventory } from "../inventory/source-inventory-document.js";
import { buildSourceInventory } from "../inventory/source-inventory.js";
import type { RunOptions } from "../options/run-options.js";
import type { WorkflowPaths } from "../paths.js";
import { sha256FileSync, sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import type { InputFingerprints } from "../steps/input-fingerprints.js";
import {
  contextSource, discoveryContextHash, formOfCase, RankContextSchema, readLabels, requireContextVersion, ScenarioContextSchema, sealRankContext, sealScenarioContext, verifyContextFiles,
  type RankContext, type ScenarioContext,
} from "./discovery-context.js";
import { aheadRank, aheadScenario, type WrittenAhead } from "./ahead.js";
import { attemptsFor, readAttempts, selectableRankings } from "./attempts.js";
import { readCharacterFacts } from "./character-facts.js";
import type { DiscoveryJobs, JobInput } from "./discovery-jobs.js";
import type { DiscoveryPaths } from "./discovery-paths.js";
import { pendingJob, type Coverage, type DiscoveryOptions, type DiscoveryStateValue, type JobState, type Prepared, type ScenarioJob, type ScenarioUpdate } from "./discovery-state.js";
import { dispatchedTuningOf, tunedPromptVersion } from "../tuning/tuning.js";
import { RankOutputSchema, rankPromptVersion, ScenarioOutputSchema, scenarioPromptVersion, type Ranking, type RankOutput, type ScenarioOutput } from "./job-schemas.js";
import { knownLabels, knownTabTexts, readLanguageStrings } from "./known-texts.js";
import { buildPlanVocabulary, readPlanVocabulary } from "./plan-vocabulary.js";
import { caseFileActions, scenarioActions, validatePlan } from "./plan-validator.js";
import { classFiles, rankPriors } from "./priors.js";
import { rankPrompt, scenarioPrompt } from "./prompts.js";
import { carriedVerdicts, mergedRankings, rankVerdictKeys, rankVerdictPaths, readRankVerdicts } from "./rank-verdicts.js";
import { isRegistryCaseFile, provedFor, readRegistry, type RegistryPaths } from "./registry.js";
import { scenarioName } from "./scenario-cases.js";
import { computeTargets, isCovered, TargetsDocumentSchema, type Target, type TargetsDocument } from "./targets.js";
import { validateRank, validateScenario } from "./validation.js";

export type DiscoveryDependencies = {
  readonly repositoryRoot: string;
  readonly paths: WorkflowPaths;
  readonly folders: DiscoveryPaths;
  /** The scenario registry and its case file. */
  readonly registry: RegistryPaths;
  readonly git: Git;
  readonly jobs: DiscoveryJobs;
  /** Builds the capture tools, not the candidate, and fingerprints the thread's inputs. */
  readonly buildTools: (options: RunOptions, signal?: AbortSignal) => Promise<InputFingerprints>;
  /** What was written ahead for a thread that starts, or null. */
  readonly takeAhead?: (threadId: string, expected: { readonly sourceSha256: string; readonly caseFileSha256: string }, signal?: AbortSignal) => Promise<WrittenAhead | null>;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

/** A discovery thread's options as the capture tools take them: no filters, no model work of the workflow's. */
export function captureOptions(options: DiscoveryOptions, caseFile = options.caseFile): RunOptions {
  return {
    caseFile, cases: [], captures: [], settingsOverlay: options.settingsOverlay, threshold: options.threshold, canonicalCache: options.canonicalCache,
    canonicalCacheSource: options.canonicalCacheSource, noOcr: true, tessdata: null, only: null, recapture: false, diagnosis: false, agents: options.agents,
    unattended: options.unattended, certificates: options.certificates, repair: null, widening: false, fixChanges: false,
  };
}

/** The baseline's documents as `prepare` checked them. */
export type Baseline = { readonly inventory: SourceInventory; readonly manifest: CoverageManifest; readonly scope: Scope };

/** The SHA-256 of the baseline's two documents, which every later read must find unchanged. */
export type BaselineDigest = { readonly inventory: string; readonly manifest: string };

/** A baseline document of another schema version gets an error that says how to replace it, not a list of every field that differs. */
function requireReadableVersion(path: string, current: number): void {
  const found = readDocument(path, z.looseObject({ schemaVersion: z.number() })).schemaVersion;
  if (found === current) return;
  throw new SetupError(`${path} has schema version ${found}, which discovery does not read; start a new thread: run npm start of this checkout, whose inventory writes version ${current}, and discover from it.`);
}

/**
 * Reads the baseline's documents and the scope. With a digest, documents that changed since `prepare` checked them, or a scope that
 * differs from the manifest's, are a setup error: targets, contexts and proofs must all be measured against the same baseline.
 */
export function readBaseline(folder: string, repositoryRoot: string, digest?: BaselineDigest): Baseline & { readonly digest: BaselineDigest } {
  for (const file of ["source-inventory.json", "coverage-manifest.json"]) {
    if (!existsSync(join(folder, file))) throw new SetupError(`The baseline has no ${file}: ${join(folder, file)} is missing; run npm start, whose inventory writes it.`);
  }
  const found = { inventory: sha256FileSync(join(folder, "source-inventory.json")), manifest: sha256FileSync(join(folder, "coverage-manifest.json")) };
  if (digest !== undefined && (found.inventory !== digest.inventory || found.manifest !== digest.manifest)) {
    throw new SetupError(`The baseline documents in ${folder} changed since the thread started; start a new thread.`);
  }
  requireReadableVersion(join(folder, "source-inventory.json"), SourceInventorySchema.shape.schemaVersion.value);
  requireReadableVersion(join(folder, "coverage-manifest.json"), CoverageManifestSchema.shape.schemaVersion.value);
  const baseline = {
    inventory: readDocument(join(folder, "source-inventory.json"), SourceInventorySchema),
    manifest: readDocument(join(folder, "coverage-manifest.json"), CoverageManifestSchema),
    scope: readScope(join(repositoryRoot, defaultScopeFile)),
  };
  if (digest !== undefined && baseline.scope.sha256 !== baseline.manifest.scope.sha256) throw new SetupError(`${defaultScopeFile} changed since the baseline; start a new thread.`);
  return { ...baseline, digest: found };
}

function coverageOf(manifest: CoverageManifest): Coverage {
  const { controls, interactions } = manifest.totals;
  return { controls: { active: controls.active, observed: controls.observed }, interactions: { active: interactions.active, exercised: interactions.exercised } };
}

/** The fixture cases of a thread; a case file that changed since the thread started is a setup error, since its sealed contexts describe the old one. */
export function fixtureCases(caseFile: string, expectedSha256: string): readonly PlannedCase[] {
  if (sha256Text(readFileSync(caseFile, "utf8")) !== expectedSha256) throw new SetupError(`The case file ${caseFile} changed since the thread started; start a new thread.`);
  return planCases(caseFile, [], []).cases;
}

/** The fixture cases the jobs see: the one `--case` named, else every case; a name the case file does not have is a setup error. */
export function shownCases(cases: readonly PlannedCase[], options: Pick<DiscoveryOptions, "onlyCase" | "caseFile">): readonly PlannedCase[] {
  if (options.onlyCase === undefined) return cases;
  const found = cases.filter((item) => item.name === options.onlyCase);
  if (found.length === 0) {
    throw new SetupError(`--case names '${options.onlyCase}', which is no fixture case of ${options.caseFile}; its cases are: ${cases.map((item) => item.name).join(", ")}.`);
  }
  return found;
}

/**
 * The targets the rank job sees: the ones `--target` named, in the targets document's order, else every target; with `--case`
 * only those a case of its mode can show (a target of the other mode's form is left out). A named target the document does not
 * hold is a setup error that says whether the registry already covers it, and so is a named target of the other mode's form.
 */
export function aimedTargets(
  targets: readonly Target[], covered: readonly string[], options: Pick<DiscoveryOptions, "onlyTargets">, caseMode: "build" | "career" | null = null,
): readonly Target[] {
  const fits = (target: Target) => caseMode === null || target.mode === null || target.mode === caseMode;
  const named = options.onlyTargets;
  if (named === undefined) return targets.filter(fits);
  const problems = named.map((id) => {
    const target = targets.find((item) => item.id === id);
    if (target === undefined) return covered.includes(id) ? `'${id}' is covered: the registry proved all of it for this source` : `'${id}' is no target of the baseline`;
    return fits(target) ? null : `'${id}' is a target of the ${target.mode} form, which the ${caseMode} case --case names does not open`;
  }).filter((problem) => problem !== null);
  if (problems.length > 0) throw new SetupError(`--target: ${problems.join("; ")}. targets.json of a discovery without --target lists the targets.`);
  return targets.filter((target) => named.includes(target.id));
}

/** The tab texts of every form the fixtures open in. */
function tabTexts(cases: readonly PlannedCase[], baseline: Baseline, root: string): Record<string, string[]> {
  const strings = readLanguageStrings(root);
  const forms = [...new Set(cases.map((item) => formOfCase(item)))].sort();
  return Object.fromEntries(forms.map((form) => [form, knownTabTexts(form, baseline.inventory, baseline.manifest, strings)]));
}

/** Discovery on the real host: the baseline and its guards, targets, contexts, the jobs and validation. */
export class DiscoveryService {
  constructor(private readonly dependencies: DiscoveryDependencies) {}

  /** Checks the baseline against the working tree and the candidate, builds the tools, writes the targets and seals the rank context. */
  async prepare(threadId: string, options: DiscoveryOptions, signal?: AbortSignal): Promise<Prepared> {
    const { repositoryRoot: root, git, paths, log } = this.dependencies;
    if (isRegistryCaseFile(options.caseFile, this.dependencies.registry)) {
      throw new SetupError(`${options.caseFile} is the registry's own case file, which discovery rewrites; name the fixture case file with --case-file.`);
    }
    const folders = this.dependencies.folders.thread(threadId);
    mkdirSync(folders.root, { recursive: true });
    const baselineFolder = join(paths.threadFolder(options.from), "inventory");
    const baseline = readBaseline(baselineFolder, root);
    const { manifest } = baseline;
    if (manifest.runs.length === 0) throw new SetupError(`The baseline ${baselineFolder} read no capture run, so it observed nothing.`);
    const current = buildSourceInventory(root, compiledSourcePaths(root, git));
    if (current.sourceSha256 !== manifest.sourceSha256 || baseline.inventory.sourceSha256 !== manifest.sourceSha256) {
      throw new SetupError(`The app's C# source files differ from the baseline's (source hash now ${current.sourceSha256.slice(0, 12)}, baseline ${manifest.sourceSha256.slice(0, 12)}); run npm start again.`);
    }
    if (current.languageSha256 !== baseline.inventory.languageSha256) {
      throw new SetupError(`The English language file, which gives the texts of the message boxes the baseline's bindings show, differs from the baseline's; run npm start again.`);
    }
    if (baseline.scope.sha256 !== manifest.scope.sha256) throw new SetupError(`${defaultScopeFile} changed since the baseline; run npm start again.`);
    const candidateSource = recordedCandidateSource(paths);
    requireRecordedSource(candidateSource, "only the workflow's build step records it. Run npm start, which builds it.");
    requireSameSource(candidateSource, await compiledSourceIdentity(root, git), "discovery would run another candidate than the source shows. Run npm start again.");
    const candidateSha256 = recordedCandidateSha256(paths);
    if (candidateSha256 === undefined) throw new SetupError("The candidate's build recorded no SHA-256; run npm start, which builds it.");
    const other = manifest.runs.find((run) => run.candidateSha256 !== candidateSha256);
    if (other !== undefined) {
      throw new SetupError(`The baseline run ${other.runFolder} captured the candidate ${other.candidateSha256.slice(0, 12)}, not the built one (${candidateSha256.slice(0, 12)}); run npm start again.`);
    }
    const caseFileSha256 = sha256Text(readFileSync(options.caseFile, "utf8"));
    const cases = fixtureCases(options.caseFile, caseFileSha256);
    const registry = readRegistry(this.dependencies.registry);
    const timings = cases[0]!;
    if (registry !== null && (registry.startupDelaySeconds !== timings.startupDelaySeconds || registry.settleMilliseconds !== timings.settleMilliseconds)) {
      throw new SetupError(`The registry renders its cases with a startup delay of ${registry.startupDelaySeconds} s and a settle time of ${registry.settleMilliseconds} ms, but ${options.caseFile} has ${timings.startupDelaySeconds} s and ${timings.settleMilliseconds} ms: a scenario would be replayed under timings it was not proven with.`);
    }
    const shown = shownCases(cases, options);
    const attempts = attemptsFor(readAttempts(this.dependencies.registry.attempts), manifest.sourceSha256);
    const verdicts = readRankVerdicts(rankVerdictPaths(this.dependencies.folders).file);
    const proved = provedFor(registry, manifest.sourceSha256);
    const targetInput = { baselineThread: options.from, inventory: baseline.inventory, manifest };
    const targets = computeTargets({ ...targetInput, provedControls: proved.controls, provedInteractions: proved.interactions, provedTooltips: proved.tooltips });
    // The baseline's targets that the registry's proofs for this source leave nothing of, which the targets document drops.
    const coveredTargets = computeTargets({ ...targetInput, provedControls: new Set(), provedInteractions: new Set() }).targets
      .filter((target) => isCovered(target, proved)).map((target) => target.id);
    const ranked = aimedTargets(targets.targets, coveredTargets, options, options.onlyCase === undefined ? null : shown[0]!.mode);
    // The contexts show the facts of the cases they show; a character file without them stops the thread before the build.
    if (ranked.length > 0) for (const item of shown) readCharacterFacts(item.fixturePath);
    const fingerprints = options.ahead === true ? null : await this.dependencies.buildTools(captureOptions(options), signal);
    writeFileSync(folders.targets, `${JSON.stringify(targets, null, 2)}\n`);
    log(`Discovery: ${targets.targets.length} targets from thread ${options.from}; ${targets.outOfReach.total} bindings out of the actions' reach.`);
    if (options.onlyTargets !== undefined) log(`Discovery: aimed at ${ranked.map((target) => target.id).join(", ")}.`);
    if (options.onlyCase !== undefined) {
      log(`Discovery: every plan uses the fixture case ${options.onlyCase}; ${ranked.length} targets of its mode or of no case's form.`);
    }
    const prepared = {
      baselineFolder, baselineDigest: baseline.digest, sourceSha256: manifest.sourceSha256, candidateSha256, candidateSource, caseFileSha256, fingerprints, targetsPath: folders.targets, targets: targets.targets.length,
      registryEntries: registry?.entries.length ?? 0, coverageBefore: coverageOf(manifest), outOfReach: targets.outOfReach, coveredTargets,
    };
    if (ranked.length === 0) return { ...prepared, snapshot: null, rankContext: null };
    const ahead = options.ahead === true ? null : await this.dependencies.takeAhead?.(threadId, { sourceSha256: manifest.sourceSha256, caseFileSha256 }, signal) ?? null;
    const snapshot = await createSourceSnapshot(root, folders.source, git);
    requireSameSource(candidateSource, snapshot.compiledIdentity, "the jobs would read another source than the candidate's. Run npm start again.");
    const fixes = readArchivedFixes(fixArchiveOf(fixesRootOf(root)));
    const priors = rankPriors(ranked.map((target) => ({
      target, classFiles: classFiles(baseline.inventory.classes.find((item) => item.name === target.class)!),
      fixtureCases: shown.filter((item) => item.mode === target.mode).map((item) => item.name),
    })), fixes);
    const input = {
      baselineThread: options.from, sourceSha256: manifest.sourceSha256, tabTexts: tabTexts(shown, baseline, snapshot.folder),
      vocabulary: buildPlanVocabulary(baseline.inventory, baseline.manifest, readLanguageStrings(snapshot.folder)),
      source: contextSource(snapshot, candidateSha256), fixtures: shown,
    };
    const seal = (judged: readonly Target[]) => {
      const ids = new Set(judged.map((target) => target.id));
      return sealRankContext({
        ...input, targets: [...judged], priors: priors.filter((prior) => ids.has(prior.target)),
        attempts: Object.fromEntries(judged.map((target) => [target.id, [...(attempts[target.id] ?? [])]])),
      }, folders.rank);
    };
    // The keys are of what a job would see of every target, so that they are compared with the stored ones like for like.
    let sealed = await seal(ranked);
    const { provider, model, effort } = options.agents.jobs.rank;
    const keys = rankVerdictKeys(sealed.context, {
      promptVersion: tunedPromptVersion(rankPromptVersion, dispatchedTuningOf(options.tuning, "rank")), agent: { provider, model, effort },
    });
    const carried = carriedVerdicts(sealed.context, keys, verdicts);
    const judged = ranked.filter((target) => carried[target.id] === undefined);
    if (judged.length < ranked.length) {
      sealed = await seal(judged);
      log(`Discovery: ${ranked.length - judged.length} targets keep their verdict, ${judged.length} are judged.`);
    }
    log(`Discovery: rank context sealed with ${sealed.context.priors?.length ?? 0} priors of ${fixes.length} archived fix changes.`);
    // A rank written ahead was judged on what its own thread sealed: its verdicts are stored under that thread's keys.
    const judgedKeys: Readonly<Record<string, string>> = aheadRank(ahead, sealed.context) === null ? keys : ahead!.rankKeys ?? {};
    const rankKeys = Object.fromEntries(judged.flatMap((target): [string, string][] => (judgedKeys[target.id] === undefined ? [] : [[target.id, judgedKeys[target.id]!]])));
    return {
      ...prepared, snapshot: { folder: snapshot.folder, identity: snapshot.identity, commit: snapshot.commit }, rankContext: { folder: folders.rank, hash: sealed.hash },
      rankKeys, ...(Object.keys(carried).length === 0 ? {} : { carried }), ...(ahead === null ? {} : { ahead }),
    };
  }

  private jobInput(state: DiscoveryStateValue, signal: AbortSignal | undefined): JobInput {
    return { threadId: state.threadId, options: state.options, spentMs: state.agentMilliseconds, ...(signal === undefined ? {} : { signal }) };
  }

  private prepared(state: DiscoveryStateValue): Prepared & { snapshot: NonNullable<Prepared["snapshot"]>; rankContext: NonNullable<Prepared["rankContext"]> } {
    const { prepared } = state;
    if (prepared === null || prepared.snapshot === null || prepared.rankContext === null) throw new Error("A discovery job ran before its context was sealed.");
    return prepared as Prepared & { snapshot: NonNullable<Prepared["snapshot"]>; rankContext: NonNullable<Prepared["rankContext"]> };
  }

  /**
   * Runs the rank job on the sealed context, unless a rank written ahead fits it or every verdict was carried over. The answer
   * holds the carried verdicts beside the judged ones; the job's record keeps only what the job judged.
   */
  async rank(state: DiscoveryStateValue, store: BaseStore, signal?: AbortSignal): Promise<{ rank: JobState<RankOutput>; chargedMs: number }> {
    const prepared = this.prepared(state);
    const context = readSealed(prepared.rankContext.folder, prepared.rankContext.hash, RankContextSchema);
    const carried: NonNullable<Prepared["carried"]> = prepared.carried ?? {};
    const withCarried = (rank: JobState<RankOutput>): JobState<RankOutput> => (rank.answer === null ? rank
      : { ...rank, answer: { ...rank.answer, output: { ...rank.answer.output, rankings: mergedRankings(rank.answer.output.rankings, carried) } } });
    const ahead = aheadRank(prepared.ahead, context);
    if (ahead !== null) return { rank: withCarried(ahead), chargedMs: 0 };
    if (context.targets.length === 0) {
      // Nothing to judge: the answer is the carried verdicts, under the record of the latest of them.
      const latest = Object.values(carried).reduce((left, right) => (right.judgedUtc > left.judgedUtc ? right : left));
      const { provider, model, effort } = state.options.agents.jobs.rank;
      const answer = { recordId: latest.recordId, provider, model, effort, output: { rankings: mergedRankings([], carried) } };
      return { rank: { status: "done", answer, waiting: null, failure: null, records: [] }, chargedMs: 0 };
    }
    const tuning = dispatchedTuningOf(state.options.tuning, "rank");
    const step = await this.dependencies.jobs.run({
      kind: "rank", label: "rank", recordPrefix: `${state.threadId}/rank`, subject: { kind: "discovery-thread", id: state.threadId },
      contextFolder: prepared.rankContext.folder, contextHash: prepared.rankContext.hash, snapshotFolder: prepared.snapshot.folder,
      logsFolder: this.dependencies.folders.thread(state.threadId).logs, promptVersion: tunedPromptVersion(rankPromptVersion, tuning), prompt: (paths) => rankPrompt(context, paths, tuning),
      schema: RankOutputSchema, validate: (output) => validateRank(output, context),
    }, state.rankJob, this.jobInput(state, signal), store);
    return { rank: withCarried(step.state), chargedMs: step.chargedMs };
  }

  /** Selects the targets that are not infeasible, those with a scenario written ahead first, then untried ones by the attempts the rank saw, and seals a scenario context for each. */
  async select(state: DiscoveryStateValue): Promise<{ selected: string[]; scenarios: Record<string, ScenarioJob> }> {
    const prepared = this.prepared(state);
    const output = state.rankJob.answer?.output;
    if (output === undefined) throw new Error("Selection ran without a rank answer.");
    // The sealed context has the attempts of the judged targets only; each carried verdict brings its target's.
    const attempts = {
      ...readSealed(prepared.rankContext.folder, prepared.rankContext.hash, RankContextSchema).attempts,
      ...Object.fromEntries(Object.entries(prepared.carried ?? {}).map(([id, verdict]) => [id, [...verdict.attempts]])),
    };
    const isAhead = (ranking: Ranking) => prepared.ahead?.scenarios[ranking.targetId] !== undefined;
    const selectable = selectableRankings(output.rankings, attempts);
    const chosen = [...selectable.filter(isAhead), ...selectable.filter((ranking) => !isAhead(ranking))].slice(0, state.options.targets);
    const targets = readDocument(prepared.targetsPath, TargetsDocumentSchema) as TargetsDocument;
    const baseline = readBaseline(prepared.baselineFolder, this.dependencies.repositoryRoot, prepared.baselineDigest);
    const cases = shownCases(fixtureCases(state.options.caseFile, prepared.caseFileSha256), state.options);
    const strings = readLanguageStrings(prepared.snapshot.folder);
    const labels = knownLabels(baseline.inventory, baseline.manifest, strings);
    const texts = tabTexts(cases, baseline, prepared.snapshot.folder);
    const vocabulary = buildPlanVocabulary(baseline.inventory, baseline.manifest, strings);
    const scenarios: Record<string, ScenarioJob> = {};
    for (const [position, ranking] of chosen.entries()) {
      const target = targets.targets.find((item) => item.id === ranking.targetId)!;
      const folder = this.dependencies.folders.thread(state.threadId).scenario(position + 1);
      const sealed = await sealScenarioContext({
        baselineThread: state.options.from, sourceSha256: prepared.sourceSha256, tabTexts: texts,
        source: { folder: "../source", identity: prepared.snapshot.identity, commit: prepared.snapshot.commit, candidate: prepared.candidateSha256 },
        target, attempts: [...(attempts[target.id] ?? [])], rank: { score: ranking.score, feasibility: ranking.feasibility, case: ranking.case, reason: ranking.reason },
        fixtures: cases, labels, vocabulary,
      }, folder);
      scenarios[target.id] = {
        ...(aheadScenario(prepared.ahead, { target, fixtures: sealed.context.fixtures }) ?? pendingJob<ScenarioOutput>()), targetId: target.id, index: position + 1, contextFolder: folder, contextHash: sealed.hash, ranking,
        validation: null, case: null, scenario: null,
      };
    }
    this.dependencies.log(`Discovery: ${chosen.length} targets selected: ${chosen.map((ranking) => `${ranking.targetId} (${ranking.score})`).join(", ") || "none"}.`);
    return { selected: chosen.map((ranking) => ranking.targetId), scenarios };
  }

  /** Runs one target's scenario job on its sealed context. */
  async scenario(state: DiscoveryStateValue, targetId: string, store: BaseStore, signal?: AbortSignal): Promise<{ update: ScenarioUpdate; chargedMs: number }> {
    const prepared = this.prepared(state);
    const job = state.scenarios[targetId];
    if (job === undefined) throw new Error(`No scenario of target ${targetId}.`);
    const context = readSealed(job.contextFolder, job.contextHash, ScenarioContextSchema);
    const tuning = dispatchedTuningOf(state.options.tuning, "scenario");
    const step = await this.dependencies.jobs.run({
      kind: "scenario", label: `scenario ${targetId}`, recordPrefix: `${state.threadId}/${targetId}/scenario`, subject: { kind: "discovery-target", id: targetId },
      contextFolder: job.contextFolder, contextHash: job.contextHash, snapshotFolder: prepared.snapshot.folder,
      logsFolder: this.dependencies.folders.thread(state.threadId).logs, promptVersion: tunedPromptVersion(scenarioPromptVersion, tuning), prompt: (paths) => scenarioPrompt(context, paths, tuning),
      schema: ScenarioOutputSchema, validate: (output) => validateScenario(output, context),
    }, job, this.jobInput(state, signal), store);
    return { update: { targetId, ...step.state }, chargedMs: step.chargedMs };
  }

  waitForQuota(marks: Parameters<DiscoveryJobs["waitForQuota"]>[0], signal?: AbortSignal): Promise<void> {
    return this.dependencies.jobs.waitForQuota(marks, signal);
  }

  /** Validates every plan against its context's vocabulary and names the valid ones' cases. */
  validate(state: DiscoveryStateValue): Record<string, ScenarioUpdate> {
    if (state.prepared === null) throw new Error("Validation ran before discovery was prepared.");
    const cases = fixtureCases(state.options.caseFile, state.prepared.caseFileSha256);
    const updates: Record<string, ScenarioUpdate> = {};
    for (const job of Object.values(state.scenarios)) {
      const plan = job.answer?.output.plan;
      if (job.status !== "done" || plan == null) continue;
      const context = readSealed(job.contextFolder, job.contextHash, ScenarioContextSchema);
      const labels = new Set(readLabels(job.contextFolder, context));
      const reasons = validatePlan(plan, { fixtures: context.fixtures, labels, classes: readPlanVocabulary(job.contextFolder, context), caseActions: caseFileActions });
      if (reasons.length > 0) {
        this.dependencies.log(`scenario ${job.targetId}: invalid plan: ${reasons.join("; ")}.`);
        updates[job.targetId] = { targetId: job.targetId, validation: reasons };
        continue;
      }
      const fixture = cases.find((item) => item.name === plan.case)!;
      const scenario = scenarioName(job.targetId, plan.case, scenarioActions(plan));
      const name = caseName(fixture.mode, fixture.fixturePath, scenario);
      updates[job.targetId] = { targetId: job.targetId, validation: [], case: name, scenario };
    }
    return updates;
  }
}

/** A sealed context, read again; one that changed since it was sealed is a setup error. */
export function readSealed<T extends RankContext | ScenarioContext>(folder: string, hash: string, schema: z.ZodType<T>): T {
  requireContextVersion(join(folder, "context.json"), "start a new discovery thread");
  const context = readDocument(join(folder, "context.json"), schema);
  if (discoveryContextHash(context) !== hash) throw new SetupError(`The context in ${folder} changed after it was sealed.`);
  verifyContextFiles(folder, context);
  return context;
}

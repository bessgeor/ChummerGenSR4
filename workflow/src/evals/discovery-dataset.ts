import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { canonicalJson } from "../diagnosis/context.js";
import {
  DiscoveryContextSchema, discoveryContextHash, requireContextVersion, ScenarioContextSchema, verifyContextFiles, type RankContext, type ScenarioContext,
} from "../discovery/discovery-context.js";
import { discoveryPaths } from "../discovery/discovery-paths.js";
import { defaultScopeFile } from "../inventory/inventory-service.js";
import type { WorkflowPaths } from "../paths.js";
import { RankOutputSchema, ScenarioOutputSchema } from "../discovery/job-schemas.js";
import { actedControlNames, scenarioActions, selectedTabNames } from "../discovery/plan-validator.js";
import { actionsSha256 } from "../discovery/scenario-cases.js";
import { SetupError } from "../host/setup-error.js";
import { fingerprintFolder, sha256FileSync, sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { MeasuredUnderSchema, type MeasuredUnder } from "./capture-conditions.js";
import { datasetFolders, partitionOf, partitions } from "./dataset.js";
import type { EvalRecord } from "./eval-record.js";
import { renameWithRetry } from "../host/rename-with-retry.js";

/**
 * A proven scenario's plan as gold: its fixture case, the tab names it selected and the controls it acted on; an item frozen before
 * acting plans were scored has no `actedControls`, which reads as none.
 */
const ScenarioGoldSchema = z.strictObject({
  kind: z.literal("scenario"), case: z.string().min(1), selectedTabs: z.array(z.string().min(1)), actedControls: z.array(z.string().min(1)).optional(),
});
/** What a rank's thread found out: the targets it proved, and the ones it ran without proof. */
const RankGoldSchema = z.strictObject({ kind: z.literal("rank"), proven: z.array(z.string().min(1)), notProven: z.array(z.string().min(1)) });

const ItemSchema = z.strictObject({
  itemId: z.string().min(1),
  /** The partition key: a scenario's target, a rank's context hash. */
  key: z.string().min(1),
  contextHash: z.string().regex(/^[0-9a-f]{64}$/),
  sourceIdentity: z.string().regex(/^[0-9a-f]{64}$/),
  records: z.array(z.string()).min(1),
  gold: z.union([ScenarioGoldSchema, RankGoldSchema]).nullable(),
  partition: z.enum(partitions),
  /**
   * A scenario item's recorded plans with the yield their discovery capture labelled them with, by the SHA-256 of their fixture case
   * and actions; the earliest record of a plan counts. A plan that did not pass validation, one whose capture is `execution-failed`
   * and one measured otherwise than the item's earliest record has none.
   */
  recorded: z.array(z.strictObject({ actionsSha256: z.string().regex(/^[0-9a-f]{64}$/), yield: z.number().int().nonnegative() })).optional(),
  /**
   * A scenario item's coverage baseline in `baselines/<digest>/`, the controls and bindings the registry had proved for its source
   * before its earliest record's thread, and what that record's yield was measured under, as its label states them: what
   * `run --capture` captures and measures a plan's yield with. Absent when no record's label states them, or the baseline's documents
   * or the scope were gone or had changed when the item was frozen.
   */
  baseline: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  proved: z.strictObject({ controls: z.array(z.string()), interactions: z.array(z.string()), tooltips: z.array(z.string()).optional() }).optional(),
  measuredUnder: MeasuredUnderSchema.optional(),
});
export type DiscoveryDatasetItem = z.infer<typeof ItemSchema>;

export const DiscoveryDatasetSchema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  version: z.number().int().positive(),
  previousHash: z.string().nullable(),
  reason: z.string().nullable(),
  jobKind: z.enum(["rank", "scenario"]),
  seed: z.string().min(1),
  testPercent: z.number().int().min(0).max(100),
  frozenUtc: z.string(),
  items: z.array(ItemSchema).min(1),
  datasetHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type DiscoveryDataset = z.infer<typeof DiscoveryDatasetSchema>;

export type DiscoveryFreezeInput = {
  readonly name: string;
  readonly jobKind: "rank" | "scenario";
  readonly seed: string;
  readonly testPercent: number;
  readonly reason: string | null;
  readonly datasetsFolder: string;
  /** A discovery thread's folder. */
  readonly threadFolder: (threadId: string) => string;
  readonly records: readonly EvalRecord[];
  /** The inventory folder of a workflow thread, a discovery context's baseline. */
  readonly baselineFolder: (workflowThread: string) => string;
  /** The scope file whose content a baseline's manifest must record to be frozen with it. */
  readonly scopeFile: string;
  readonly now: () => Date;
  readonly log: (line: string) => void;
  /** Whether a record becomes an item, or part of one; every record does when absent. The others still give their gold. */
  readonly includes?: (record: EvalRecord) => boolean;
  /** Called with the folder of the version about to be frozen, once it is chosen and before the freeze starts. */
  readonly onVersion?: (folder: string) => void;
};

/** Where a freeze finds the discovery threads, their baselines and the scope file. */
export function discoveryFreezeFolders(paths: WorkflowPaths): Pick<DiscoveryFreezeInput, "threadFolder" | "baselineFolder" | "scopeFile"> {
  return {
    threadFolder: (threadId) => discoveryPaths(paths.repositoryRoot).thread(threadId).root,
    baselineFolder: (threadId) => join(paths.threadFolder(threadId), "inventory"), scopeFile: join(paths.repositoryRoot, defaultScopeFile),
  };
}

/** The files of a frozen coverage baseline. */
const baselineFiles = { inventory: "source-inventory.json", manifest: "coverage-manifest.json", scope: "scope.json" } as const;
type BaselineFiles = Record<keyof typeof baselineFiles, string>;

/** The files of a frozen coverage baseline folder. */
export function frozenBaselineFiles(folder: string): BaselineFiles {
  return { inventory: join(folder, baselineFiles.inventory), manifest: join(folder, baselineFiles.manifest), scope: join(folder, baselineFiles.scope) };
}

/** The digest of a coverage baseline: the SHA-256 of its three files' hashes. */
function baselineDigest(files: BaselineFiles): string {
  return sha256Text(canonicalJson({ inventory: sha256FileSync(files.inventory), manifest: sha256FileSync(files.manifest), scope: sha256FileSync(files.scope) }));
}

/**
 * The coverage baseline of a scenario context as the freeze can copy it: the baseline thread's inventory documents and the scope
 * file, when both documents are the ones the item's yields were measured against and the manifest records the scope file's content;
 * else null, with the reason logged.
 */
function baselineSource(input: DiscoveryFreezeInput, context: ScenarioContext, measured: MeasuredUnder): BaselineFiles | null {
  const folder = input.baselineFolder(context.baselineThread);
  const files = { inventory: join(folder, baselineFiles.inventory), manifest: join(folder, baselineFiles.manifest), scope: input.scopeFile };
  const missing = Object.values(files).filter((path) => !existsSync(path));
  if (missing.length > 0) {
    input.log(`Freeze: the baseline of thread ${context.baselineThread} is not frozen, as ${missing.join(", ")} no longer exists; run --capture cannot measure its items.`);
    return null;
  }
  const changed = (["inventory", "manifest"] as const).filter((name) => sha256FileSync(files[name]) !== measured.baseline[name]).map((name) => files[name]);
  if (changed.length > 0) {
    input.log(`Freeze: the baseline of thread ${context.baselineThread} is not frozen, as ${changed.join(", ")} changed since discovery measured against it; `
      + "run --capture cannot measure its items.");
    return null;
  }
  const manifest = readDocument(files.manifest, z.looseObject({ scope: z.looseObject({ sha256: z.string() }) }));
  if (manifest.scope.sha256 !== sha256FileSync(files.scope)) {
    input.log(`Freeze: the baseline of thread ${context.baselineThread} is not frozen, as ${input.scopeFile} changed since it; run --capture cannot measure its items.`);
    return null;
  }
  return files;
}

/** The SHA-256 of a scenario record's fixture case and actions, for a plan that passed validation; null for an abstention and an invalid plan. */
function recordedPlanSha256(record: EvalRecord): string | null {
  const outcome = record.labels.discovery?.outcome;
  if (outcome === "abstained" || outcome === "invalid-plan") return null;
  const plan = ScenarioOutputSchema.parse(record.output).plan;
  return plan === null ? null : actionsSha256(plan.case, scenarioActions(plan));
}

/** What an item's yields are measured against: what its records' labels state about the registry and the capture. */
type Reference = { readonly proved: NonNullable<DiscoveryDatasetItem["proved"]>; readonly measuredUnder: MeasuredUnder };

function referenceOf(record: EvalRecord): Reference | null {
  const label = record.labels.discovery;
  return label === null || label.provedBefore === null || label.measuredUnder === null ? null : { proved: label.provedBefore, measuredUnder: label.measuredUnder };
}

/**
 * The plans of a scenario item's records with their labelled yield, the earliest record of each plan counting. A record without a
 * yield (labelled before yields were recorded, or its capture `execution-failed`) gives none, and neither does one measured otherwise
 * than the item's reference, whose yield would not be comparable with the others.
 */
function recordedYields(records: readonly EvalRecord[], reference: Reference, log: (line: string) => void): NonNullable<DiscoveryDatasetItem["recorded"]> {
  const recorded: NonNullable<DiscoveryDatasetItem["recorded"]> = [];
  for (const record of records) {
    const label = record.labels.discovery;
    if (label === null || label.yield === null) continue;
    if (canonicalJson(referenceOf(record)) !== canonicalJson(reference)) {
      log(`Freeze: the yield of record ${record.recordId} is left out: it was measured otherwise than its item's earliest record.`);
      continue;
    }
    const actions = recordedPlanSha256(record);
    if (actions !== null && !recorded.some((entry) => entry.actionsSha256 === actions)) recorded.push({ actionsSha256: actions, yield: label.yield });
  }
  return recorded;
}

/** The records of an item from the earliest job on: by start time, then by record ID. */
function chronological(records: readonly EvalRecord[]): EvalRecord[] {
  return [...records].sort((left, right) => (left.startedUtc !== right.startedUtc ? (left.startedUtc < right.startedUtc ? -1 : 1) : left.recordId < right.recordId ? -1 : 1));
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new SetupError(`The discovery context ${path} cannot be read: ${(error as Error).message}`);
  }
}

/**
 * The contexts of a discovery thread by hash: its rank folder and its scenario folders, read once per thread. A context sealed in
 * another format than the current one cannot be staged for the current prompts, so it is not listed and its records are left out; one that is not JSON at all is a setup error.
 */
function threadContexts(threadFolder: string): Map<string, { readonly folder: string; readonly kind: "rank" | "scenario" }> {
  const folders = existsSync(threadFolder) ? readdirSync(threadFolder).filter((name) => name === "rank" || /^scenario-\d+$/.test(name)).map((name) => join(threadFolder, name)) : [];
  const contexts = new Map<string, { folder: string; kind: "rank" | "scenario" }>();
  for (const folder of folders.filter((entry) => existsSync(join(entry, "context.json")))) {
    const parsed = DiscoveryContextSchema.safeParse(readJson(join(folder, "context.json")));
    if (parsed.success) contexts.set(discoveryContextHash(parsed.data), { folder, kind: parsed.data.kind });
  }
  return contexts;
}

/** Tells whether a discovery record's context, in the current format, and its thread's snapshot still exist, so that it can be frozen; each thread is read once. */
export function frozenDiscoveryCheck(threadFolder: (threadId: string) => string): (record: EvalRecord) => boolean {
  const threads = new Map<string, ReturnType<typeof threadContexts>>();
  return (record) => {
    const folder = threadFolder(record.threadId);
    let contexts = threads.get(record.threadId);
    if (contexts === undefined) {
      contexts = existsSync(join(folder, "source")) ? threadContexts(folder) : new Map();
      threads.set(record.threadId, contexts);
    }
    return contexts.get(record.contextHash)?.kind === record.jobKind;
  };
}

/**
 * A scenario record's gold is its proven plan; a rank record's is what its thread's scenarios showed of the targets it ranked: those
 * proven, and those that executed without proof. A scenario that did not execute says nothing about its target.
 */
function goldOf(record: EvalRecord, scenariosByThread: ReadonlyMap<string, readonly EvalRecord[]>): DiscoveryDatasetItem["gold"] {
  if (record.jobKind === "scenario") {
    if (record.labels.discovery?.outcome !== "proven") return null;
    const plan = ScenarioOutputSchema.parse(record.output).plan!;
    return { kind: "scenario", case: plan.case, selectedTabs: selectedTabNames(plan.actions), actedControls: actedControlNames(plan.actions) };
  }
  const ranked = new Set(RankOutputSchema.parse(record.output).rankings.map((ranking) => ranking.targetId));
  const scenarios = (scenariosByThread.get(record.threadId) ?? []).filter((item) => ranked.has(item.subject.id));
  const targets = (outcome: string) => [...new Set(scenarios.filter((item) => item.labels.discovery!.outcome === outcome).map((item) => item.subject.id))].sort();
  return { kind: "rank", proven: targets("proven"), notProven: targets("not-proven") };
}

/**
 * One item's gold from its records: the earliest proven plan of a scenario item; for a rank item shared by several threads, every
 * target any of them proved, and the ones they ran without proof that none proved.
 */
export function mergeGold(golds: readonly DiscoveryDatasetItem["gold"][]): DiscoveryDatasetItem["gold"] {
  const ranks = golds.filter((gold): gold is Extract<NonNullable<DiscoveryDatasetItem["gold"]>, { kind: "rank" }> => gold?.kind === "rank");
  if (ranks.length === 0) return golds.find((gold) => gold !== null) ?? null;
  const proven = [...new Set(ranks.flatMap((gold) => gold.proven))].sort();
  return { kind: "rank", proven, notProven: [...new Set(ranks.flatMap((gold) => gold.notProven))].filter((target) => !proven.includes(target)).sort() };
}

export function discoveryDatasetHash(dataset: Omit<DiscoveryDataset, "datasetHash">): string {
  return sha256Text(canonicalJson(dataset));
}

/** Verifies a copied context against its hash (and its labels file) and a copied snapshot against its identity. */
async function verifyCopies(
  folder: string, jobKind: "rank" | "scenario", item: Pick<DiscoveryDatasetItem, "itemId" | "contextHash" | "sourceIdentity" | "baseline">,
): Promise<RankContext | ScenarioContext> {
  const copies = datasetFolders(folder);
  if (item.baseline !== undefined) {
    const files = frozenBaselineFiles(copies.baseline(item.baseline));
    if (Object.values(files).some((path) => !existsSync(path)) || baselineDigest(files) !== item.baseline) {
      throw new SetupError(`Dataset item ${item.itemId}: its baseline copy ${copies.baseline(item.baseline)} is missing or differs from its digest.`);
    }
  }
  const contextFolder = copies.context(item.contextHash);
  if (!existsSync(join(contextFolder, "context.json"))) throw new SetupError(`Dataset item ${item.itemId}: its context copy ${contextFolder} is missing.`);
  requireContextVersion(join(contextFolder, "context.json"), "freeze a new version of the dataset");
  const context = readDocument(join(contextFolder, "context.json"), DiscoveryContextSchema);
  if (context.kind !== jobKind || discoveryContextHash(context) !== item.contextHash) throw new SetupError(`Dataset item ${item.itemId}: its context copy ${contextFolder} differs from its hash.`);
  verifyContextFiles(contextFolder, context);
  const source = copies.source(item.sourceIdentity);
  if (!existsSync(source) || await fingerprintFolder(source, true) !== item.sourceIdentity) {
    throw new SetupError(`Dataset item ${item.itemId}: its snapshot copy ${source} differs from its identity.`);
  }
  return context;
}

/** Reads a rank or scenario dataset and verifies its hash and every copy. */
export async function loadDiscoveryDataset(folder: string): Promise<{ dataset: DiscoveryDataset; contexts: ReadonlyMap<string, RankContext | ScenarioContext> }> {
  const dataset = readDocument(join(folder, "dataset.json"), DiscoveryDatasetSchema);
  const { datasetHash: stored, ...rest } = dataset;
  if (discoveryDatasetHash(rest) !== stored) throw new SetupError(`The dataset ${folder} differs from its hash.`);
  const contexts = new Map<string, RankContext | ScenarioContext>();
  for (const item of dataset.items) contexts.set(item.itemId, await verifyCopies(folder, dataset.jobKind, item));
  return { dataset, contexts };
}

/** Freezes the next version of a rank or scenario dataset from the labelled workflow records whose context is still in their thread. */
export async function freezeDiscoveryDataset(input: DiscoveryFreezeInput): Promise<{ folder: string; dataset: DiscoveryDataset }> {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(input.name)) throw new SetupError(`A dataset name is lower-case letters, digits and dashes, got '${input.name}'.`);
  type Draft = { key: string; contextHash: string; sourceIdentity: string; records: EvalRecord[]; contextFolder: string; sourceFolder: string };
  const drafts = new Map<string, Draft>();
  const chosen = input.records.filter((record) => record.origin === "workflow" && record.jobKind === input.jobKind && record.result.status === "succeeded" && record.labels.discovery !== null && (input.includes?.(record) ?? true));
  const contextsByThread = new Map<string, ReturnType<typeof threadContexts>>();
  for (const record of chosen) {
    const threadFolder = input.threadFolder(record.threadId);
    if (!contextsByThread.has(record.threadId)) contextsByThread.set(record.threadId, threadContexts(threadFolder));
    const found = contextsByThread.get(record.threadId)!.get(record.contextHash);
    const contextFolder = found === undefined || found.kind !== record.jobKind ? null : found.folder;
    if (contextFolder === null || !existsSync(join(threadFolder, "source"))) {
      input.log(`Freeze: record ${record.recordId} is left out: its context (in the current format) or its thread's snapshot no longer exists.`);
      continue;
    }
    const context = readDocument(join(contextFolder, "context.json"), DiscoveryContextSchema);
    const itemId = sha256Text(record.contextHash).slice(0, 16);
    const draft = drafts.get(itemId) ?? {
      key: record.jobKind === "scenario" ? record.subject.id : record.contextHash, contextHash: record.contextHash, sourceIdentity: context.source.identity,
      records: [], contextFolder, sourceFolder: join(threadFolder, "source"),
    };
    draft.records.push(record);
    drafts.set(itemId, draft);
  }
  if (drafts.size === 0) throw new SetupError(`No succeeded, labelled workflow ${input.jobKind} record has its context in its thread folder; there is nothing to freeze.`);
  const nameFolder = join(input.datasetsFolder, input.name);
  const versions = existsSync(nameFolder) ? readdirSync(nameFolder).map((entry) => /^v(\d+)$/.exec(entry)).flatMap((match) => (match === null ? [] : [Number(match[1])])) : [];
  const previous = versions.length === 0 ? 0 : Math.max(...versions);
  const before = previous === 0 ? null : readDocument(join(nameFolder, `v${previous}`, "dataset.json"), z.looseObject({ seed: z.string(), testPercent: z.number(), datasetHash: z.string(), jobKind: z.string() }));
  if (before !== null && (before.seed !== input.seed || before.testPercent !== input.testPercent || before.jobKind !== input.jobKind)) {
    throw new SetupError(`Dataset ${input.name} v${previous} was frozen for ${before.jobKind} with seed '${before.seed}' and ${before.testPercent}% test; `
      + `v${previous + 1} must keep them. Freeze under a new --name.`);
  }
  input.onVersion?.(join(nameFolder, `v${previous + 1}`));
  const partial = join(nameFolder, `v${previous + 1}.partial`);
  rmSync(partial, { recursive: true, force: true });
  const copies = datasetFolders(partial);
  const scenariosByThread = new Map<string, EvalRecord[]>();
  for (const record of input.records.filter((item) => item.origin === "workflow" && item.jobKind === "scenario" && item.labels.discovery !== null)) {
    scenariosByThread.set(record.threadId, [...(scenariosByThread.get(record.threadId) ?? []), record]);
  }
  const items: DiscoveryDatasetItem[] = [];
  for (const [itemId, draft] of [...drafts].sort(([left], [right]) => (left < right ? -1 : 1))) {
    if (!existsSync(copies.context(draft.contextHash))) cpSync(draft.contextFolder, copies.context(draft.contextHash), { recursive: true });
    if (!existsSync(copies.source(draft.sourceIdentity))) cpSync(draft.sourceFolder, copies.source(draft.sourceIdentity), { recursive: true });
    const sorted = [...draft.records].sort((left, right) => (left.recordId < right.recordId ? -1 : 1));
    const gold = mergeGold(sorted.map((record) => goldOf(record, scenariosByThread)));
    const item: DiscoveryDatasetItem = {
      itemId, key: draft.key, contextHash: draft.contextHash, sourceIdentity: draft.sourceIdentity, records: sorted.map((record) => record.recordId), gold,
      partition: partitionOf(input.seed, draft.key, input.testPercent),
    };
    if (input.jobKind === "scenario") {
      const context = readDocument(join(draft.contextFolder, "context.json"), ScenarioContextSchema);
      const earliest = chronological(sorted);
      const reference = earliest.map(referenceOf).find((value) => value !== null) ?? null;
      if (reference === null) input.log(`Freeze: no record of scenario item ${itemId} states what its yield was measured under; it has no recorded yield and run --capture cannot measure it.`);
      item.recorded = reference === null ? [] : recordedYields(earliest, reference, input.log);
      const files = reference === null ? null : baselineSource(input, context, reference.measuredUnder);
      if (files !== null && reference !== null) {
        const digest = baselineDigest(files);
        if (!existsSync(copies.baseline(digest))) {
          mkdirSync(copies.baseline(digest), { recursive: true });
          const copied = frozenBaselineFiles(copies.baseline(digest));
          for (const name of Object.keys(baselineFiles) as (keyof typeof baselineFiles)[]) cpSync(files[name], copied[name]);
        }
        item.baseline = digest;
        item.proved = {
          controls: [...reference.proved.controls], interactions: [...reference.proved.interactions],
          ...(reference.proved.tooltips === undefined ? {} : { tooltips: [...reference.proved.tooltips] }),
        };
        item.measuredUnder = reference.measuredUnder;
      }
    }
    items.push(item);
  }
  for (const item of items) await verifyCopies(partial, input.jobKind, item);
  const content: Omit<DiscoveryDataset, "datasetHash"> = {
    schemaVersion: 1, name: input.name, version: previous + 1, previousHash: before?.datasetHash ?? null, reason: input.reason, jobKind: input.jobKind,
    seed: input.seed, testPercent: input.testPercent, frozenUtc: input.now().toISOString(), items,
  };
  const dataset = DiscoveryDatasetSchema.parse({ ...content, datasetHash: discoveryDatasetHash(content) });
  mkdirSync(partial, { recursive: true });
  writeFileSync(join(partial, "dataset.json"), `${JSON.stringify(dataset, null, 2)}\n`);
  const folder = join(nameFolder, `v${previous + 1}`);
  renameWithRetry(partial, folder);
  return { folder, dataset };
}

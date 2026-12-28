import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import { isSizeDifference, sizePromptVersion } from "../diagnosis/prompts.js";
import { SetupError } from "../host/setup-error.js";
import { partitionOf, type Partition } from "../evals/dataset.js";
import { discoveryFreezeFolders, frozenDiscoveryCheck } from "../evals/discovery-dataset.js";
import type { EvaluatedJobKind } from "../evals/evaluated-job-kinds.js";
import { readRecord, recordNamespace, type EvalRecord } from "../evals/eval-record.js";
import { isGradable } from "../evals/hindsight.js";
import { challengedHypothesis, recordContext } from "../evals/record-context.js";
import type { WorkflowPaths } from "../paths.js";
import { defaultMaximumExposures, type Exposure } from "./holdout.js";

/** The automatic dataset's seed and test share: fixed, so every version keeps each cluster and target in its partition. */
export const autoDatasetSeed = "auto";
export const autoDatasetTestPercent = 50;
/** The most items a partition of an automatic dataset has: every one costs a model job in up to two runs. A ranking reads every target, so its jobs take many times as long as the others. */
export const autoDatasetItems: Readonly<Record<EvaluatedJobKind, number>> = { hypothesis: 24, challenge: 24, rank: 12, scenario: 24 };

/** The records of a job kind. One search reads them: pages by offset would repeat or miss a record that a running workflow stores in between. */
async function recordsOf(store: BaseStore, jobKind: EvaluatedJobKind): Promise<EvalRecord[]> {
  return (await store.search(recordNamespace(jobKind), { limit: Number.MAX_SAFE_INTEGER })).map((item) => readRecord(item.value));
}

const isDiscoveryAnswer = (record: EvalRecord): boolean => record.origin === "workflow" && record.result.status === "succeeded" && record.labels.discovery !== null;

/** The targets a ranking's record ranks, read without the rest of its output, which an older record may state otherwise. */
const RankedTargetsSchema = z.object({ rankings: z.array(z.object({ targetId: z.string() })) });

/**
 * The workflow records an automatic dataset of the job kind can measure a prompt on. One about a size difference has a section
 * no eval run measures. A discovery answer needs gold for `reached`: a scenario a proven plan, a ranking a target it ranked
 * that was tried.
 */
export async function measurableRecords(store: BaseStore, jobKind: EvaluatedJobKind): Promise<EvalRecord[]> {
  const records = await recordsOf(store, jobKind);
  if (jobKind === "scenario") return records.filter((record) => isDiscoveryAnswer(record) && record.labels.discovery!.outcome === "proven");
  if (jobKind === "rank") {
    const tried = (await recordsOf(store, "scenario")).filter((record) => isDiscoveryAnswer(record) && ["proven", "not-proven"].includes(record.labels.discovery!.outcome));
    return records.filter((record) => {
      if (!isDiscoveryAnswer(record)) return false;
      const ranked = new Set(RankedTargetsSchema.parse(record.output).rankings.map((ranking) => ranking.targetId));
      return tried.some((scenario) => scenario.threadId === record.threadId && ranked.has(scenario.subject.id));
    });
  }
  return records.filter((record) => isGradable(record) && !record.promptVersion.split("+").includes(sizePromptVersion));
}

/** Whether a freeze can take a record: its context and snapshot are as the record's job saw them and, for a challenge, its hypothesis is known. */
export type CanBeFrozen = (record: EvalRecord) => boolean;

export async function frozenCheck(store: BaseStore, paths: WorkflowPaths): Promise<CanBeFrozen> {
  const ofDiscovery = frozenDiscoveryCheck(discoveryFreezeFolders(paths).threadFolder);
  const hypotheses = await recordsOf(store, "hypothesis");
  return (record) => {
    try {
      if (record.jobKind === "rank" || record.jobKind === "scenario") return ofDiscovery(record);
      return !isSizeDifference(recordContext(paths.threadFolder, record).manifest) && (record.jobKind !== "challenge" || challengedHypothesis(hypotheses, record) !== null);
    } catch (error) {
      // A context that is missing, changed, unreadable or in another format.
      if (error instanceof SetupError || error instanceof z.ZodError) return false;
      throw error;
    }
  };
}

/** What decides a record's partition: its ranking's context, else its cluster or target. */
export const partitionKeyOf = (record: EvalRecord): string => (record.jobKind === "rank" ? record.contextHash : record.subject.id);

/** What makes one item of records: their context and, for challenges, the hypothesis they challenged. */
const itemOf = (record: EvalRecord): string => `${record.contextHash}:${record.jobKind === "challenge" ? record.challenged : ""}`;

/** The items of an automatic dataset: whether a record belongs to one, and how many there are in each partition. */
export type SelectedItems = { readonly includes: (record: EvalRecord) => boolean; readonly items: Readonly<Record<Partition, number>> };

/**
 * The items of the next automatic dataset: the newest ones, at most `autoDatasetItems` in a partition. A test item is left
 * out when, with it, as many candidates as allowed have already seen the dataset's test items, which would refuse every
 * candidate of the tuning.
 */
export function selectedItems(records: readonly EvalRecord[], exposures: readonly Exposure[], canBeFrozen: CanBeFrozen): SelectedItems {
  const chosen = new Set<string>();
  const items = { development: 0, test: 0 };
  const seen = new Set<Exposure>();
  const newestFirst = [...records].sort((left, right) => (left.finishedUtc !== right.finishedUtc ? (left.finishedUtc > right.finishedUtc ? -1 : 1) : left.recordId < right.recordId ? -1 : 1));
  for (const record of newestFirst) {
    const key = partitionKeyOf(record);
    const partition = partitionOf(autoDatasetSeed, key, autoDatasetTestPercent);
    if (chosen.has(itemOf(record)) || items[partition] >= autoDatasetItems[record.jobKind as EvaluatedJobKind]) continue;
    const added = partition === "development" ? [] : exposures.filter((exposure) => exposure.jobKind === record.jobKind && exposure.testItems.includes(key) && !seen.has(exposure));
    if (added.length > 0 && seen.size + added.length >= defaultMaximumExposures) continue;
    // Reads the thread's folder, so it comes last and only until the partitions are full.
    if (!canBeFrozen(record)) continue;
    for (const exposure of added) seen.add(exposure);
    items[partition]++;
    chosen.add(itemOf(record));
  }
  return { includes: (record) => chosen.has(itemOf(record)) && canBeFrozen(record), items };
}

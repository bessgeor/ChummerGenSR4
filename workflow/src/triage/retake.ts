import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import { CaptureResultsSchema, type CaptureResults } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { observe } from "../diagnosis/check.js";
import type { RunOptions } from "../options/run-options.js";
import { readCaseDetails } from "../steps/case-details.js";
import { sha256File, sha256Text } from "../steps/fingerprint.js";
import { readDocument } from "../steps/read-document.js";
import { differingShare, readPng } from "../widening/png-pixels.js";
import { TriageDocumentSchema, type TriageDocument } from "./triage-document.js";

/**
 * Why a cluster is or is not investigated after the retake: `several-cases` (more than one case shows it, so it was not
 * retaken), `seen-again` (it was dropped as a one-off before and is back in new captures), `recurred`, `inconclusive`
 * (the retake cannot tell), or dropped as `not-reproduced`.
 */
export const retakeVerdicts = ["several-cases", "seen-again", "recurred", "inconclusive", "not-reproduced"] as const;
export type RetakeVerdict = (typeof retakeVerdicts)[number];

/** `retake.json`: the retake run, apart from its execution outcome, and what became of every triage cluster. */
export const RetakeDocumentSchema = z.strictObject({
  threadId: z.string(),
  /** Null when no cluster needed new captures. */
  run: z.strictObject({ runFolder: z.string(), status: z.union([z.literal(0), z.literal(1), z.literal(2)]), coverageValid: z.boolean(), invalidReasons: z.array(z.string()) }).nullable(),
  clusters: z.array(z.strictObject({ clusterId: z.string(), verdict: z.enum(retakeVerdicts), reason: z.string() })),
});
export type RetakeDocument = z.infer<typeof RetakeDocumentSchema>;

/** What the retake reports back to the graph; the full result is in its `retake.json`. */
export type RetakeSummary = {
  readonly path: string;
  readonly runFolder: string | null;
  /** The clusters that are not investigated in this thread. */
  readonly dropped: readonly string[];
  readonly lines: readonly string[];
};

/** A difference that did not come back, kept in the store under `["one-off", <cluster ID>]` so that its next appearance is known not to be the first. */
export const OneOffRecordSchema = z.strictObject({
  /** The run that showed the difference. */
  runFolder: z.string(),
  /**
   * The SHA-256 of the canonical captures, by capture, when they came from the cache and only they changed in the retake:
   * a later run shows the same difference again for as long as the cache holds them.
   */
  cachedCanonical: z.record(z.string(), z.string()).nullable(),
  retakeRun: z.string(),
  threadId: z.string(),
  recordedUtc: z.string(),
});
export type OneOffRecord = z.infer<typeof OneOffRecordSchema>;

export function oneOffNamespace(clusterId: string): string[] {
  return ["one-off", clusterId];
}

export type RetakeCaptureRequest = { readonly cases: readonly string[]; readonly captures: readonly string[]; readonly options: RunOptions; readonly signal?: AbortSignal };

export type RetakeInput = { readonly threadId: string; readonly options: RunOptions; readonly triagePath: string; readonly signal?: AbortSignal };

export type RetakeDependencies = {
  readonly capture: (request: RetakeCaptureRequest) => Promise<{ readonly status: 0 | 1 | 2; readonly runFolder: string }>;
  readonly threadFolder: string;
  readonly now: () => Date;
};

type Cluster = TriageDocument["clusters"][number];
type Entry = RetakeDocument["clusters"][number];

const results = (runFolder: string): CaptureResults => readDocument(join(runFolder, "results.json"), CaptureResultsSchema);

function capturePath(run: { runFolder: string; results: CaptureResults }, member: Cluster["members"][number], side: "canonicalCapture" | "candidateCapture"): string | null {
  const file = run.results.results.find((row) => row.case === member.case && row.capture === member.capture)?.[side];
  return file === undefined ? null : join(run.runFolder, file);
}

/** The hashes of the cluster's cached canonical captures when the candidate's captures are the same in the retake, so only the cached ones can be the odd ones out; else null. */
async function cachedCanonical(cluster: Cluster, original: string, retake: string, source: string): Promise<Record<string, string> | null> {
  if (source !== "cache") return null;
  const before = { runFolder: original, results: results(original) };
  const after = { runFolder: retake, results: results(retake) };
  const hashes: Record<string, string> = {};
  for (const member of cluster.members) {
    const [first, second] = [capturePath(before, member, "candidateCapture"), capturePath(after, member, "candidateCapture")];
    const canonical = capturePath(before, member, "canonicalCapture");
    if (first === null || second === null || canonical === null) return null;
    if (differingShare(readPng(first), readPng(second)) > before.results.threshold) return null;
    hashes[member.capture] = await sha256File(canonical);
  }
  return hashes;
}

/** Whether a record is of the very captures the cluster was found in now, rather than of an earlier appearance. */
async function sameEvidence(record: OneOffRecord, cluster: Cluster, item: TriageDocument["cases"][number]): Promise<boolean> {
  if (record.runFolder === item.runFolder) return true;
  if (record.cachedCanonical === null || item.execution.canonicalSource !== "cache") return false;
  const run = { runFolder: item.runFolder, results: results(item.runFolder) };
  for (const member of cluster.members) {
    const path = capturePath(run, member, "canonicalCapture");
    if (path === null || await sha256File(path) !== record.cachedCanonical[member.capture]) return false;
  }
  return true;
}

/**
 * Captures the clusters that only one case shows once more, on both executables and never from the canonical cache, and
 * drops those the new captures do not show. A dropped cluster stays in `triage.json`, is listed in `retake.json` and is
 * recorded in the store: when it is found again in other captures it is investigated without another retake.
 */
export async function runRetake(input: RetakeInput, store: BaseStore, dependencies: RetakeDependencies): Promise<RetakeSummary> {
  const triage = readDocument(input.triagePath, TriageDocumentSchema);
  const entries = new Map<string, Entry>();
  const enter = (clusterId: string, verdict: RetakeVerdict, reason: string) => entries.set(clusterId, { clusterId, verdict, reason });
  const retaken: { cluster: Cluster; item: TriageDocument["cases"][number] }[] = [];
  for (const cluster of triage.clusters) {
    if (cluster.cases.length > 1) {
      enter(cluster.id, "several-cases", `${cluster.cases.length} cases show it`);
      continue;
    }
    const item = triage.cases.find((other) => other.case === cluster.cases[0]);
    if (item === undefined) throw new Error(`Triage has no case for cluster ${cluster.id}.`);
    const records = (await store.search(oneOffNamespace(cluster.id), { limit: 10_000 })).map((stored) => OneOffRecordSchema.parse(stored.value));
    const same: OneOffRecord[] = [];
    const others: OneOffRecord[] = [];
    for (const record of records) (await sameEvidence(record, cluster, item) ? same : others).push(record);
    if (others.length > 0) enter(cluster.id, "seen-again", `it did not come back in the retake ${others[0]!.retakeRun}, but other captures show it again`);
    else if (same.length > 0) enter(cluster.id, "not-reproduced", `the retake ${same[0]!.retakeRun} of the same captures did not show it`);
    else retaken.push({ cluster, item });
  }

  let run: RetakeDocument["run"] = null;
  if (retaken.length > 0) {
    const union = (values: readonly string[]) => [...new Set(values)];
    const { status, runFolder } = await dependencies.capture({
      cases: union(retaken.flatMap(({ cluster }) => cluster.cases)), captures: union(retaken.flatMap(({ cluster }) => cluster.captures)),
      // A cached canonical capture may itself be the odd one out.
      options: { ...input.options, canonicalCache: null }, ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    const { execution } = readCaseDetails(runFolder, false);
    run = { runFolder, status, coverageValid: execution.coverageValid, invalidReasons: [...execution.invalidReasons] };
    const observed = results(runFolder);
    for (const { cluster, item } of retaken) {
      const observations = cluster.members.map((member) => observe(observed, member.case, member.capture));
      const differing = observations.find((observation) => observation.observation === "differs");
      if (differing !== undefined) {
        enter(cluster.id, "recurred", `${differing.case}/${differing.capture} differs again: ${differing.detail}`);
      } else if (status === 2 || !execution.coverageValid || observations.some((observation) => observation.observation !== "matches")) {
        enter(cluster.id, "inconclusive", `the retake ${runFolder} had execution failures or lacks one of its captures`);
      } else {
        const record: OneOffRecord = {
          runFolder: item.runFolder, cachedCanonical: await cachedCanonical(cluster, item.runFolder, runFolder, item.execution.canonicalSource),
          retakeRun: runFolder, threadId: input.threadId, recordedUtc: dependencies.now().toISOString(),
        };
        await store.put(oneOffNamespace(cluster.id), sha256Text(item.runFolder).slice(0, 16), OneOffRecordSchema.parse(record));
        enter(cluster.id, "not-reproduced", `the retake ${runFolder} matches`);
      }
    }
  }

  const document = RetakeDocumentSchema.parse({ threadId: input.threadId, run, clusters: triage.clusters.map((cluster) => entries.get(cluster.id)!) });
  mkdirSync(dependencies.threadFolder, { recursive: true });
  const path = join(dependencies.threadFolder, "retake.json");
  writeFileSync(path, `${JSON.stringify(document, null, 2)}\n`);
  const dropped = document.clusters.filter((entry) => entry.verdict === "not-reproduced").map((entry) => entry.clusterId);
  return { path, runFolder: run?.runFolder ?? null, dropped, lines: describeRetake(document, path) };
}

/** The retake's lines of the end-of-run report: its execution outcome apart from what it showed. */
function describeRetake(document: RetakeDocument, path: string): string[] {
  const { run, clusters } = document;
  const count = (verdict: RetakeVerdict) => clusters.filter((entry) => entry.verdict === verdict).length;
  return [
    ...(run === null ? [] : [`Retake execution: status ${run.status}, coverage ${run.coverageValid ? "valid" : `INVALID: ${run.invalidReasons.join("; ")}`}; run folder ${run.runFolder}`]),
    ...clusters.filter((entry) => entry.verdict !== "several-cases").map((entry) => `Retake ${entry.clusterId}: ${entry.verdict}; ${entry.reason}`),
    `Retake: ${count("not-reproduced")} of ${clusters.length} clusters not reproduced; ${count("recurred")} recurred, ${count("seen-again")} seen again, `
      + `${count("inconclusive")} inconclusive, ${count("several-cases")} in several cases; ${path}`,
  ];
}

import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { RunOptions } from "../src/options/run-options.js";
import { SetupError } from "../src/host/setup-error.js";
import { SqliteStore } from "../src/store/sqlite-store.js";
import type { InputFingerprints } from "../src/steps/input-fingerprints.js";
import { oneOffNamespace, recurringNamespace, RetakeDocumentSchema, runRetake, type RetakeCaptureRequest } from "../src/triage/retake.js";
import type { TriageDocument } from "../src/triage/triage-document.js";
import { scratch, triageDocument, type Spot } from "./diagnosis-fixtures.js";
import { solidPng, writeCoverage } from "./widening-fixtures.js";

type Shot = { readonly case: string; readonly capture: string; readonly passed: boolean; readonly canonical?: readonly number[]; readonly candidate?: readonly number[] };

/** A run folder with both sides' 10 x 10 captures; `canonical` and `candidate` list the pixels in another colour. */
function run(folder: string, shots: readonly Shot[], valid = true): string {
  const results = shots.map((shot) => {
    const path = (side: string) => `captures/${shot.case}/${side}/${shot.capture}.png`;
    for (const side of ["canonical", "candidate"] as const) {
      mkdirSync(dirname(join(folder, path(side))), { recursive: true });
      writeFileSync(join(folder, path(side)), solidPng(10, 10, shot[side] ?? []));
    }
    return {
      case: shot.case, characterFile: `${shot.case}.chum`, mode: "build", capture: shot.capture, passed: shot.passed, difference: shot.passed ? 0 : 0.2,
      reason: shot.passed ? "within-threshold" : "visual-difference", canonicalCapture: path("canonical"), candidateCapture: path("candidate"),
    };
  });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "results.json"), JSON.stringify({ runId: "run", threshold: 0.00004, results }));
  writeCoverage(folder, valid);
  return folder;
}

const options = { canonicalCache: "cache", captures: [] } as unknown as RunOptions;
const alpha: Spot = { case: "build-alpha", capture: "skills", x: 100 };
const id = "d-0000000000000100";

/** One retake of a triage of `spots` found in `folders`, whose new captures are `shots`. */
async function retake(root: string, thread: string, store: BaseStore, spots: readonly Spot[], folders: Record<string, string>, shots: readonly Shot[],
  extra: { readonly status?: 0 | 1 | 2; readonly source?: "live" | "cache"; readonly inputsChanged?: boolean; readonly cores?: Record<string, { x: number; y: number; width: number; height: number }> } = {}) {
  const triage: TriageDocument = triageDocument(thread, spots, folders);
  for (const item of triage.cases) item.execution.canonicalSource = extra.source ?? "live";
  for (const cluster of triage.clusters) for (const member of cluster.members) member.core = extra.cores?.[cluster.id] ?? member.core;
  const triagePath = join(root, `${thread}.json`);
  writeFileSync(triagePath, JSON.stringify(triage));
  const requests: RetakeCaptureRequest[] = [];
  const summary = await runRetake({ threadId: thread, options, triagePath, fingerprints: {} as InputFingerprints }, store, {
    requireSameInputs: async () => {
      if (extra.inputsChanged === true) throw new SetupError("inputs changed");
    },
    capture: async (request) => {
      requests.push(request);
      return { status: extra.status ?? 0, runFolder: run(join(root, `${thread}-retake`), shots, extra.status !== 2) };
    },
    threadFolder: join(root, thread), now: () => new Date("2026-12-22T00:00:00Z"),
  });
  const document = RetakeDocumentSchema.parse(JSON.parse(readFileSync(summary.path, "utf8")));
  return { summary, requests, verdicts: Object.fromEntries(document.clusters.map((entry) => [entry.clusterId, entry.verdict])), document };
}

test("one run retakes the clusters only one case shows, on both executables, and drops those that match", async () => {
  const root = scratch();
  const spots: Spot[] = [
    alpha, { case: "career-beta", capture: "common", x: 200 }, { case: "build-alpha", capture: "gear", x: 300 }, { case: "career-beta", capture: "gear", x: 300 },
  ];
  const folders = { "build-alpha": run(join(root, "a"), []), "career-beta": run(join(root, "b"), []) };
  folders["build-alpha"] = run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [1] }]);
  const store = new SqliteStore(":memory:");
  const result = await retake(root, "t1", store, spots, folders, [
    { case: "build-alpha", capture: "skills", passed: true }, { case: "career-beta", capture: "common", passed: false },
  ], { status: 1 });
  deepStrictEqual(result.requests.map(({ cases, captures }) => [cases, captures]), [[["build-alpha", "career-beta"], ["skills", "common"]]]);
  equal(result.requests[0]!.options.canonicalCache, null);
  deepStrictEqual(result.verdicts, { [id]: "not-reproduced", "d-0000000000000200": "recurred", "d-0000000000000300": "several-cases" });
  deepStrictEqual(result.summary.dropped, [id]);
  // The dropped difference is kept where a later thread finds it.
  equal((await store.search(oneOffNamespace(id))).length, 1);
  ok(result.summary.lines.at(-1)!.startsWith("Retake: 1 of 3 clusters not reproduced; 1 recurred, 0 seen again, 0 inconclusive, 1 in several cases; "));
});

test("a retake with execution failures or without the capture drops nothing", async () => {
  const root = scratch();
  const folders = { "build-alpha": run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false }]) };
  const store = new SqliteStore(":memory:");
  const failed = await retake(root, "t1", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: true }], { status: 2 });
  const missing = await retake(root, "t2", store, [alpha], folders, []);
  deepStrictEqual([failed.verdicts, missing.verdicts], [{ [id]: "inconclusive" }, { [id]: "inconclusive" }]);
  deepStrictEqual([failed.summary.dropped, missing.summary.dropped, (await store.search(oneOffNamespace(id))).length], [[], [], 0]);
});

test("a dropped difference is not retaken again for the same captures, and is investigated when other captures show it", async () => {
  const root = scratch();
  const first = { "build-alpha": run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [1] }]) };
  const store = new SqliteStore(":memory:");
  const matching: Shot[] = [{ case: "build-alpha", capture: "skills", passed: true }];
  deepStrictEqual((await retake(root, "t1", store, [alpha], first, matching)).verdicts, { [id]: "not-reproduced" });
  const again = await retake(root, "t2", store, [alpha], first, matching);
  deepStrictEqual([again.verdicts, again.requests.length, again.document.run, again.summary.dropped], [{ [id]: "not-reproduced" }, 0, null, [id]]);
  const later = { "build-alpha": run(join(root, "b"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [1] }]) };
  const back = await retake(root, "t3", store, [alpha], later, matching);
  deepStrictEqual([back.verdicts, back.requests.length, back.summary.dropped], [{ [id]: "seen-again" }, 0, []]);
  // It stays under investigation in the threads after it.
  deepStrictEqual((await retake(root, "t4", store, [alpha], later, matching)).summary.dropped, []);
  // Also when a thread reuses the captures of the first appearance again.
  deepStrictEqual((await retake(root, "t5", store, [alpha], first, matching)).verdicts, { [id]: "seen-again" });
});

test("a difference that came back once is never dropped by a later retake", async () => {
  const root = scratch();
  const folders = { "build-alpha": run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [1] }]) };
  const store = new SqliteStore(":memory:");
  deepStrictEqual((await retake(root, "t1", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: false }], { status: 1 })).verdicts, { [id]: "recurred" });
  const later = await retake(root, "t2", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: true }]);
  deepStrictEqual([later.verdicts, later.requests.length, later.summary.dropped], [{ [id]: "seen-again" }, 0, []]);
});

test("a one-off beside a lasting difference of the same capture is investigated but not kept as recurring", async () => {
  const root = scratch();
  const beside: Spot = { case: "build-alpha", capture: "skills", x: 600 };
  const other = "d-0000000000000600";
  // The first difference is pixel 0 and lasts; the second is pixel 55 and does not come back.
  const cores = { [id]: { x: 0, y: 0, width: 2, height: 2 }, [other]: { x: 4, y: 4, width: 3, height: 3 } };
  const folders = { "build-alpha": run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [0, 55] }]) };
  const store = new SqliteStore(":memory:");
  const first = await retake(root, "t1", store, [alpha, beside], folders, [{ case: "build-alpha", capture: "skills", passed: false, candidate: [0] }], { status: 1, cores });
  deepStrictEqual([first.verdicts, first.summary.dropped], [{ [id]: "recurred", [other]: "recurred" }, []]);
  const alone = { "build-alpha": run(join(root, "b"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [55] }]) };
  const later = await retake(root, "t2", store, [beside], alone, [{ case: "build-alpha", capture: "skills", passed: true }], { cores });
  deepStrictEqual([later.verdicts, later.requests.length], [{ [other]: "not-reproduced" }, 1]);
  deepStrictEqual((await retake(root, "t3", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: true }], { cores })).verdicts, { [id]: "seen-again" });
});

test("a one-off in two captures is not kept as recurring when one matches and the other shows only another difference", async () => {
  const root = scratch();
  const other = "d-0000000000000600";
  const spots: Spot[] = [alpha, { ...alpha, capture: "common" }, { case: "build-alpha", capture: "skills", x: 600 }];
  const cores = { [id]: { x: 5, y: 5, width: 1, height: 1 }, [other]: { x: 0, y: 0, width: 1, height: 1 } };
  const folders = { "build-alpha": run(join(root, "a"), [
    { case: "build-alpha", capture: "skills", passed: false, candidate: [0, 55] }, { case: "build-alpha", capture: "common", passed: false, candidate: [55] }]) };
  const store = new SqliteStore(":memory:");
  const { verdicts } = await retake(root, "t1", store, spots, folders,
    [{ case: "build-alpha", capture: "skills", passed: false, candidate: [0] }, { case: "build-alpha", capture: "common", passed: true }], { status: 1, cores });
  deepStrictEqual(verdicts, { [id]: "recurred", [other]: "recurred" });
  deepStrictEqual([(await store.search(recurringNamespace(id))).length, (await store.search(recurringNamespace(other))).length], [0, 1]);
});

test("a difference that comes back a little beside its place is kept as recurring", async () => {
  const root = scratch();
  const cores = { [id]: { x: 5, y: 5, width: 1, height: 1 } };
  const folders = { "build-alpha": run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [55] }]) };
  const store = new SqliteStore(":memory:");
  deepStrictEqual((await retake(root, "t1", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: false, candidate: [56] }], { status: 1, cores })).verdicts, { [id]: "recurred" });
  const later = await retake(root, "t2", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: true }], { cores });
  deepStrictEqual([later.verdicts, later.summary.dropped], [{ [id]: "seen-again" }, []]);
});

test("a retake whose inputs changed since the thread started captures and records nothing", async () => {
  const root = scratch();
  const folders = { "build-alpha": run(join(root, "a"), [{ case: "build-alpha", capture: "skills", passed: false }]) };
  const store = new SqliteStore(":memory:");
  await rejects(retake(root, "t1", store, [alpha], folders, [{ case: "build-alpha", capture: "skills", passed: true }], { inputsChanged: true }), SetupError);
  equal((await store.search(oneOffNamespace(id))).length, 0);
});

test("a cached canonical capture that did not change in the retake is not the odd one out", async () => {
  const root = scratch();
  const store = new SqliteStore(":memory:");
  const matching: Shot[] = [{ case: "build-alpha", capture: "skills", passed: true }];
  const found = (name: string) => ({ "build-alpha": run(join(root, name), [{ case: "build-alpha", capture: "skills", passed: false, candidate: [7] }]) });
  await retake(root, "t1", store, [alpha], found("a"), matching, { source: "cache" });
  deepStrictEqual((await retake(root, "t2", store, [alpha], found("b"), matching, { source: "cache" })).verdicts, { [id]: "seen-again" });
});

test("a cached canonical capture that was the odd one out does not count as a second appearance", async () => {
  const root = scratch();
  const store = new SqliteStore(":memory:");
  const matching: Shot[] = [{ case: "build-alpha", capture: "skills", passed: true }];
  const cached = (name: string, canonical: readonly number[]) => ({ "build-alpha": run(join(root, name), [{ case: "build-alpha", capture: "skills", passed: false, canonical }]) });
  await retake(root, "t1", store, [alpha], cached("a", [5]), matching, { source: "cache" });
  const again = await retake(root, "t2", store, [alpha], cached("b", [5]), matching, { source: "cache" });
  deepStrictEqual([again.verdicts, again.requests.length], [{ [id]: "not-reproduced" }, 0]);
  // Another canonical capture, or the same one captured live, is a new appearance.
  deepStrictEqual((await retake(root, "t3", store, [alpha], cached("c", [6]), matching, { source: "cache" })).verdicts, { [id]: "seen-again" });
  const other = new SqliteStore(":memory:");
  await retake(root, "t4", other, [alpha], cached("d", [5]), matching, { source: "cache" });
  deepStrictEqual((await retake(root, "t5", other, [alpha], cached("e", [5]), matching)).verdicts, { [id]: "seen-again" });
});

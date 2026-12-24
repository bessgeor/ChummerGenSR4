// The known differences for the code that decides what becomes of a difference once it is captured: whatever changes there,
// none of these may be taken for a match, dropped or let through. The parity loop may propose changes to that code, but
// not to this file, so a proposal that hides a real difference fails here. Only a person takes one out.
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { CaptureResult, CaptureResults } from "../../contracts/generated/typescript/parity-capture-results.js";
import { observe } from "../src/diagnosis/check.js";
import type { RunOptions } from "../src/options/run-options.js";
import type { InputFingerprints } from "../src/steps/input-fingerprints.js";
import { SqliteStore } from "../src/store/sqlite-store.js";
import { RetakeDocumentSchema, runRetake } from "../src/triage/retake.js";
import { afterRetake, attribute, blocks } from "../src/widening/attribution.js";
import { differingShare, readPng } from "../src/widening/png-pixels.js";
import { scratch, triageDocument, type Spot } from "./diagnosis-fixtures.js";
import { solidPng, writeCoverage } from "./widening-fixtures.js";

/** The plain capture. One pixel of it is just more than the threshold the loop uses. */
const [width, height] = [200, 100];
const threshold = 0.00004;

/** Each candidate against the plain capture: its size and the pixels in another colour. */
const known: Readonly<Record<string, { readonly width: number; readonly height: number; readonly pixels: readonly number[] }>> = {
  "one pixel": { width, height, pixels: [5057] },
  "one pixel in the last corner": { width, height, pixels: [width * height - 1] },
  "a changed letter": { width, height, pixels: [2202, 2203, 2402, 2602, 2603] },
  "a missing row": { width, height, pixels: Array.from({ length: 120 }, (_value, index) => 6020 + index) },
  "a window five pixels taller": { width, height: height + 5, pixels: [] },
  "a window one pixel wider": { width: width + 1, height, pixels: [] },
};
const spot: Spot = { case: "build-alpha", capture: "skills", x: 100 };
const cluster = "d-0000000000000100";

function run(folder: string, name: string, passed = false) {
  const candidate = known[name] ?? { width, height, pixels: [] };
  const path = (side: string) => `captures/build-alpha/${side}/skills.png`;
  for (const [side, bytes] of [["canonical", solidPng(width, height, [])], ["candidate", solidPng(candidate.width, candidate.height, candidate.pixels)]] as const) {
    mkdirSync(dirname(join(folder, path(side))), { recursive: true });
    writeFileSync(join(folder, path(side)), bytes);
  }
  const isSameSize = candidate.width === width && candidate.height === height;
  const row: CaptureResult = {
    case: "build-alpha", characterFile: "alpha.chum", mode: "build", capture: "skills", passed, difference: passed ? 0 : isSameSize ? candidate.pixels.length / (width * height) : 1, reason: passed ? "within-threshold" : "visual-difference",
    canonicalCapture: path("canonical"), candidateCapture: path("candidate"), canonicalSize: { width, height }, candidateSize: { width: candidate.width, height: candidate.height },
  };
  const results: CaptureResults = { runId: "run", threshold, results: [row] };
  writeFileSync(join(folder, "results.json"), JSON.stringify(results));
  writeCoverage(folder, true);
  return { runFolder: folder, row, results };
}

for (const name of Object.keys(known)) {
  test(`${name} stays a difference`, async () => {
    const root = scratch("workflow-known-");
    const found = run(join(root, "found"), name);
    ok(differingShare(readPng(join(found.runFolder, found.row.canonicalCapture!)), readPng(join(found.runFolder, found.row.candidateCapture!))) > threshold);
    equal(observe(found.results, "build-alpha", "skills").observation, "differs");

    // A retake that shows it again keeps it.
    const triage = triageDocument("t1", [spot], { "build-alpha": found.runFolder });
    for (const item of triage.cases) item.execution.canonicalSource = "live";
    const triagePath = join(root, "triage.json");
    writeFileSync(triagePath, JSON.stringify(triage));
    const summary = await runRetake({ threadId: "t1", options: { canonicalCache: null, captures: [] } as unknown as RunOptions, triagePath, fingerprints: {} as InputFingerprints }, new SqliteStore(":memory:"), {
      requireSameInputs: async () => {}, capture: async () => ({ status: 1, runFolder: run(join(root, "again"), name).runFolder }), threadFolder: join(root, "t1"), now: () => new Date("2026-12-24T00:00:00Z"),
    });
    deepStrictEqual([summary.dropped, RetakeDocumentSchema.parse(JSON.parse(readFileSync(summary.path, "utf8"))).clusters.map((entry) => [entry.clusterId, entry.verdict])], [[], [[cluster, "recurred"]]]);

    // A fix that leaves it, or brings it, is not accepted, also when a retake shows it again.
    const matching = run(join(root, "matching"), "none", true);
    const targets = new Set(["build-alpha/skills"]);
    const other = Object.keys(known).find((item) => item !== name)!;
    for (const [target, baseline] of [[targets, found], [targets, matching], [new Set<string>(), matching], [new Set<string>(), null], [new Set<string>(), run(join(root, "other"), other)]] as const) {
      const finding = attribute(found, target, baseline, threshold);
      // Only a size put right counts as better: the pixels that are left could not be seen before.
      const isSize = (row: CaptureResult) => row.candidateSize!.width !== width || row.candidateSize!.height !== height;
      if (baseline !== null && target.size === 0 && isSize(baseline.row) && !isSize(found.row)) continue;
      ok(blocks(finding), `${finding.attribution}: ${finding.detail}`);
      ok(blocks(afterRetake(finding, run(join(root, "retaken"), name), baseline, threshold)), finding.detail);
    }
  });
}

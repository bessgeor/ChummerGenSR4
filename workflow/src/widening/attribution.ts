import { join } from "node:path";
import { CaptureResultsSchema, type CaptureResult } from "../../../contracts/generated/typescript/parity-capture-results.js";
import { readDocument } from "../steps/read-document.js";
import { differingPixels } from "../triage/size-change.js";
import { differingShare, readPng } from "./png-pixels.js";

/** Why a capture of a level that is not within the threshold differs, judged against the accepted source. */
export const attributions = ["target", "introduced", "changed", "improved", "pre-existing", "unattributed", "not-reproduced"] as const;
export type Attribution = (typeof attributions)[number];

/** A capture of a level that is not within the threshold, with its attribution. */
export type Finding = {
  readonly case: string;
  readonly capture: string;
  readonly reason: CaptureResult["reason"];
  readonly difference: number;
  readonly attribution: Attribution;
  /** The run whose row was the baseline, or null when there was none. */
  readonly baselineRun: string | null;
  readonly detail: string;
  /** The retake whose row made it `not-reproduced`: what the build shows without the one-off. */
  readonly clearedBy?: string;
};

export type RunRow = { readonly runFolder: string; readonly row: CaptureResult };

/** The results of a capture run. */
export function readResults(runFolder: string) {
  return readDocument(join(runFolder, "results.json"), CaptureResultsSchema);
}

/** A row of a retake that showed a one-off to be one. */
export type ClearedRow = { readonly case: string; readonly capture: string; readonly runFolder: string };

/** The rows of runs of the accepted source, where the newest run's row for a case and capture is its baseline. */
export class BaselineIndex {
  private readonly rows = new Map<string, RunRow>();

  /** `runs` oldest first. `cleared` names the rows of retakes that stand for those of the runs: a retake can hold other rows, which no finding lists. */
  constructor(runs: readonly string[], cleared: readonly ClearedRow[] = []) {
    for (const runFolder of runs) this.add(runFolder);
    for (const item of cleared) {
      const row = readResults(item.runFolder).results.find((other) => other.case === item.case && other.capture === item.capture);
      if (row !== undefined) this.rows.set(key(row.case, row.capture), { runFolder: item.runFolder, row });
    }
  }

  add(runFolder: string): void {
    for (const row of readResults(runFolder).results) this.rows.set(key(row.case, row.capture), { runFolder, row });
  }

  find(caseName: string, capture: string): RunRow | null {
    return this.rows.get(key(caseName, capture)) ?? null;
  }
}

export function key(caseName: string, capture: string): string {
  return `${caseName}/${capture}`;
}

/** Whether two rows' candidate captures have the same pixels within the threshold; two missing captures count as the same. */
function sameCandidate(left: RunRow, right: RunRow, threshold: number): { same: boolean; detail: string } {
  const path = (item: RunRow) => (item.row.candidateCapture === undefined ? null : join(item.runFolder, item.row.candidateCapture));
  const leftPath = path(left);
  const rightPath = path(right);
  if (leftPath === null || rightPath === null) {
    return leftPath === rightPath ? { same: true, detail: "no candidate capture in either run" } : { same: false, detail: "the candidate capture is missing in one run" };
  }
  const share = differingShare(readPng(leftPath), readPng(rightPath));
  return { same: share <= threshold, detail: `candidate pixels differ from the baseline's in a share of ${share}` };
}

/** How much wider and higher a row's candidate is than the canonical capture; null when a side was not captured. */
function sizeError(row: CaptureResult): readonly [number, number] | null {
  const { canonicalSize: canonical, candidateSize: candidate } = row;
  return canonical === undefined || candidate === undefined ? null : [candidate.width - canonical.width, candidate.height - canonical.height];
}

/** How many pixels of a row's two captures differ, laid on each other at the top left. */
function difference(item: RunRow): number {
  const { canonicalCapture, candidateCapture } = item.row;
  if (canonicalCapture === undefined || candidateCapture === undefined) return Number.POSITIVE_INFINITY;
  return differingPixels(readPng(join(item.runFolder, canonicalCapture)), readPng(join(item.runFolder, candidateCapture)));
}

/**
 * Whether a row's width or height is now the canonical one and was not in its baseline, the other is as it was or
 * canonical too, and fewer pixels differ: a capture that only came a little nearer, or lost content, is no improvement.
 */
function correctedSize(found: RunRow, baseline: RunRow): boolean {
  const [now, before] = [sizeError(found.row), sizeError(baseline.row)];
  if (now === null || before === null) return false;
  const corrected = [0, 1].filter((axis) => now[axis] === 0 && before[axis] !== 0);
  const kept = [0, 1].every((axis) => now[axis] === 0 || now[axis] === before[axis]);
  return corrected.length > 0 && kept && difference(found) < difference(baseline);
}

/**
 * Attributes a row that is not within the threshold: `target` when it is a capture of the cluster, else against its
 * baseline row; `unattributed` without one. A capture whose width or height the patch corrected is `improved`:
 * what still differs in it could not be compared before. `threshold` is the level run's.
 */
export function attribute(found: RunRow, targets: ReadonlySet<string>, baseline: RunRow | null, threshold: number): Finding {
  const { row } = found;
  const finding = (attribution: Attribution, detail: string): Finding => ({
    case: row.case, capture: row.capture, reason: row.reason, difference: row.difference, attribution, baselineRun: baseline?.runFolder ?? null, detail,
  });
  if (targets.has(key(row.case, row.capture))) return finding("target", "a capture of the cluster is not within the threshold");
  if (baseline === null) return finding("unattributed", "no run of the accepted source has this capture");
  if (baseline.row.passed) return finding("introduced", `the accepted source passed it (${baseline.row.difference})`);
  if (correctedSize(found, baseline)) return finding("improved", `the accepted source differed too (${baseline.row.reason}), and its width or height is now the canonical one`);
  const compared = sameCandidate(found, baseline, threshold);
  return finding(compared.same ? "pre-existing" : "changed", `the accepted source differed too (${baseline.row.reason}, ${baseline.row.difference}); ${compared.detail}`);
}

/** Only pre-existing differences, captures whose size the patch corrected and differences the retake did not show again let a level pass. */
export function blocks(finding: Finding): boolean {
  return finding.attribution !== "pre-existing" && finding.attribution !== "improved" && finding.attribution !== "not-reproduced";
}

/**
 * A finding after a retake of the level: `not-reproduced` when its capture is within the threshold there, or differs
 * there only as the accepted source does, which a capture of the cluster must not; else as it was. `retaken` is null when the retake has no such capture.
 */
export function afterRetake(finding: Finding, retaken: RunRow | null, baseline: RunRow | null, threshold: number): Finding {
  if (!blocks(finding) || retaken === null) return finding;
  if (finding.attribution === "target" && !retaken.row.passed) return finding;
  const again = retaken.row.passed ? null : attribute(retaken, new Set(), baseline, threshold);
  if (again !== null && blocks(again)) return finding;
  const shown = again === null ? "is within the threshold" : `is ${again.attribution} (${again.detail})`;
  return { ...finding, attribution: "not-reproduced", clearedBy: retaken.runFolder, detail: `${finding.attribution} in the level run (${finding.detail}), but ${shown} in the retake ${retaken.runFolder}` };
}

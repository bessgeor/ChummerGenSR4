import { join } from "node:path";
import type { PixelRect, ReportRow } from "../../../contracts/generated/typescript/parity-compare-report.js";
import { SetupError } from "../host/setup-error.js";
import { readPng, type Pixels } from "../widening/png-pixels.js";
import type { Member, Size } from "./clusters.js";

const prefix = "size:";

/** At most this many pixels apart, the differing bands of two captures start and end at the same place: a window's parts keep their pixel heights whatever its size. */
export const maximumBandShift = 8;

const signed = (value: number): string => (value < 0 ? String(value) : `+${value}`);

/** What a size difference has in the place of an image hash: how much wider and higher the candidate's capture is. */
export function sizeChange(canonical: Size, candidate: Size): string {
  return `${prefix}${signed(candidate.width - canonical.width)},${signed(candidate.height - canonical.height)}`;
}

export function isSizeChange(imageHash: string): boolean {
  return imageHash.startsWith(prefix);
}

function sameRow(left: Pixels, leftRow: number, right: Pixels, rightRow: number): boolean {
  const stride = left.width * 4;
  return left.rgba.compare(right.rgba, rightRow * stride, (rightRow + 1) * stride, leftRow * stride, (leftRow + 1) * stride) === 0;
}

/**
 * The canonical rows between the equal rows at the top of both captures and the equal rows at their bottom; the whole
 * canonical capture when the widths differ, since no row can be equal then.
 */
export function differingBand(canonical: Pixels, candidate: Pixels): PixelRect {
  if (canonical.width !== candidate.width) return { x: 0, y: 0, width: canonical.width, height: canonical.height };
  const rows = Math.min(canonical.height, candidate.height);
  let top = 0;
  while (top < rows && sameRow(canonical, top, candidate, top)) top++;
  let bottom = 0;
  while (bottom < rows - top && sameRow(canonical, canonical.height - 1 - bottom, candidate, candidate.height - 1 - bottom)) bottom++;
  return { x: 0, y: top, width: canonical.width, height: canonical.height - top - bottom };
}

/** The pixels that differ with both captures laid on each other at the top left, those only one of them has included. */
export function differingPixels(canonical: Pixels, candidate: Pixels): number {
  const width = Math.min(canonical.width, candidate.width);
  const height = Math.min(canonical.height, candidate.height);
  let equal = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (canonical.rgba.readUInt32BE((y * canonical.width + x) * 4) === candidate.rgba.readUInt32BE((y * candidate.width + x) * 4)) equal++;
    }
  }
  return canonical.width * canonical.height + candidate.width * candidate.height - width * height - equal;
}

/** Whether two captures with the same change of size differ in the same band of rows; with a change of width every row differs, so the change alone decides. */
export function sameBand(imageHash: string, left: PixelRect, right: PixelRect): boolean {
  if (!imageHash.startsWith(`${prefix}+0,`)) return true;
  return Math.abs(left.y - right.y) <= maximumBandShift && Math.abs(left.y + left.height - right.y - right.height) <= maximumBandShift;
}

/** The cluster member of a report row whose two captures have different sizes: the comparer analyzes no pixels of it, so both whole captures are its evidence. */
export function sizeMember(row: ReportRow, runFolder: string): Member {
  if (row.canonicalCapture === undefined || row.candidateCapture === undefined) {
    throw new SetupError(`${runFolder}: the size difference ${row.case}/${row.capture} names no captures.`);
  }
  const canonicalCrop = join(runFolder, row.canonicalCapture);
  const candidateCrop = join(runFolder, row.candidateCapture);
  const canonical = readPng(canonicalCrop);
  const candidate = readPng(candidateCrop);
  const size = { canonical: { width: canonical.width, height: canonical.height }, candidate: { width: candidate.width, height: candidate.height } };
  return {
    case: row.case, capture: row.capture, runFolder, discrepancy: `${row.case}/${row.capture}#size`, imageHash: sizeChange(size.canonical, size.candidate),
    core: differingBand(canonical, candidate), crop: { x: 0, y: 0, ...size.canonical }, captureSize: size.canonical,
    differingPixels: differingPixels(canonical, candidate), canonicalCrop, candidateCrop, size,
  };
}

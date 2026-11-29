// What a scenario's yield was measured under. Yields are counted together only when they were measured alike, so a capture of a
// changed plan runs with the inputs and timings of the discovery whose record it stands beside.
import { z } from "zod";
import type { InputFingerprints } from "../steps/input-fingerprints.js";

/** The fingerprints of what decides a capture's result: the machine and app environment, both apps, the overlay and the capture tools. */
export const CaptureInputsSchema = z.strictObject({
  environment: z.string(), canonicalExecutable: z.string(), canonicalSupport: z.string(), candidate: z.string(), overlay: z.string(), captureTools: z.string(),
});
export type CaptureInputs = z.infer<typeof CaptureInputsSchema>;

/** What a scenario record's yield was measured under: its coverage baseline, its capture inputs and its capture's timings and threshold. */
export const MeasuredUnderSchema = z.strictObject({
  /** The SHA-256 of the baseline's source inventory and coverage manifest, as discovery checked them. */
  baseline: z.strictObject({ inventory: z.string(), manifest: z.string() }),
  inputs: CaptureInputsSchema,
  startupDelaySeconds: z.number().nonnegative(),
  settleMilliseconds: z.number().nonnegative(),
  threshold: z.number().nullable(),
});
export type MeasuredUnder = z.infer<typeof MeasuredUnderSchema>;

export function captureInputsOf(fingerprints: InputFingerprints): CaptureInputs {
  const { environment, canonicalExecutable, canonicalSupport, candidate, overlay, captureTools } = fingerprints;
  return { environment, canonicalExecutable, canonicalSupport, candidate, overlay, captureTools };
}

/** The names of the capture inputs that differ. */
export function differingInputs(measured: CaptureInputs, current: CaptureInputs): string[] {
  return (Object.keys(CaptureInputsSchema.shape) as (keyof CaptureInputs)[]).filter((name) => measured[name] !== current[name]);
}

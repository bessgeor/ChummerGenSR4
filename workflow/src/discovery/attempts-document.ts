import { z } from "zod";

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * What a target's scenario job came to: admitted, executed without anything to admit, why its plan did not run or prove, or
 * `job-failed` when the job gave no usable answer (`invalid_output` or `refused`).
 */
export const attemptOutcomes = ["admitted", "no-new-proof", "invalid-plan", "failed-plan", "execution-failed", "abstained", "job-failed"] as const;
export type AttemptOutcome = (typeof attemptOutcomes)[number];

/** One scenario job of a target, once its discovery registered. */
export const AttemptSchema = z.strictObject({
  outcome: z.enum(attemptOutcomes),
  /** The discovery thread whose scenario job it was. */
  thread: z.string().min(1),
  attemptedUtc: z.string().min(1),
});
export type Attempt = z.infer<typeof AttemptSchema>;

/** `parity/discovery/attempts.json`: by source inventory hash and target ID, every attempt in the order they were registered. */
export const AttemptsDocumentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  sources: z.record(sha256, z.record(z.string().min(1), z.array(AttemptSchema).min(1))),
});
export type AttemptsDocument = z.infer<typeof AttemptsDocumentSchema>;

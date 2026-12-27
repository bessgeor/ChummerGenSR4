import { z } from "zod";
import { jobKinds, type JobKind } from "../agents/agent-job.js";
import { evaluatedJobKinds } from "../evals/evaluated-job-kinds.js";

/** Where a finding goes. */
export const retroExits = ["tuning", "eval-case", "tooling-debt"] as const;
export type RetroExit = (typeof retroExits)[number];

export const maximumFindings = 5;

const text = z.string().trim().min(1);

const FindingSchema = z.strictObject({
  title: text,
  /** What keeps happening, and what it costs. */
  problem: text,
  /** The runs that show it, by the names of the table, each with what went wrong there. */
  runs: z.array(z.strictObject({ run: text, why: text })).min(1),
  /** How many runs of the table it holds for, and how that was checked. */
  extent: text,
  exit: z.enum(retroExits),
  /** The guidance for the job, what should have come out, or what is missing. */
  proposal: text,
});
export type Finding = z.infer<typeof FindingSchema>;

export const RetroOutputSchema = z.strictObject({
  outcome: z.enum(["findings", "nothing"]),
  reason: text,
  findings: z.array(FindingSchema).max(maximumFindings),
});
export type RetroOutput = z.infer<typeof RetroOutputSchema>;

/** The exits a job kind has: only a kind that evals measure can be tuned. */
export function exitsOf(jobKind: JobKind): readonly RetroExit[] {
  const isMeasured = (evaluatedJobKinds as readonly string[]).includes(jobKind);
  return retroExits.filter((exit) => exit !== "tuning" || isMeasured);
}

/** Why an answer cannot be taken; empty when it can. `runs` are the names in the table. */
export function validateRetro(
  output: RetroOutput,
  jobKind: JobKind,
  runs: ReadonlySet<string>,
): string[] {
  const { outcome, findings } = output;
  if (outcome === "nothing")
    return findings.length === 0 ? [] : ["the outcome is nothing, but there are findings"];
  if (findings.length === 0) return ["the outcome is findings, but there are none"];
  const exits = exitsOf(jobKind);
  return findings.flatMap((finding) => {
    const names = finding.runs.map((shown) => shown.run);
    const where = `finding "${finding.title}"`;
    return [
      ...names
        .filter((name) => !runs.has(name))
        .map((name) => `${where} names the run ${name}, which the table does not have`),
      ...(new Set(names).size === names.length ? [] : [`${where} names a run twice`]),
      ...(exits.includes(finding.exit)
        ? []
        : [`${where} goes to ${finding.exit}; ${jobKind} jobs only have ${exits.join(", ")}`]),
    ];
  });
}

/** `retro.json` of a retro: what it looked at and what it found. */
export const RetroDocumentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  retroId: z.string().regex(/^retro-/),
  jobKind: z.enum(jobKinds),
  /** A try on chosen runs or with another model: the next retro of the job kind ignores it. */
  trial: z.boolean(),
  endedUtc: z.string(),
  /** The eval record of the retro's own job. */
  record: z.string().min(1),
  /** When the last run finished that counted: the next retro starts after it. */
  lastUtc: z.string(),
  /** The runs until then that had not ended, which the next retro still takes. */
  open: z.array(z.string()),
  /** The eval records of the table's rows, by their names there. */
  runs: z.record(z.string(), z.string()),
  /** The names of the runs it was given in full. */
  read: z.array(z.string()),
  answer: RetroOutputSchema,
});
export type RetroDocument = z.infer<typeof RetroDocumentSchema>;

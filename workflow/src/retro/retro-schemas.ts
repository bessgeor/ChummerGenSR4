import { z } from "zod";
import { jobKinds } from "../agents/agent-job.js";
import { evaluatedJobKinds } from "../evals/evaluated-job-kinds.js";
import { MeasuredSuccessSchema, successErrors, SuccessSchema, type Row } from "./success.js";
import { retroTopics, type RetroSubject } from "./task-kinds.js";

/** Where a finding goes. */
export const retroExits = ["tuning", "eval-case", "tooling-debt"] as const;
export type RetroExit = (typeof retroExits)[number];

export const maximumFindings = 5;

const text = z.string().trim().min(1);

const FindingSchema = z.strictObject({
  title: text,
  /** What keeps happening, and what it costs. */
  problem: text,
  /** The runs or tasks that show it, by the names of the table, each with what went wrong there. */
  runs: z.array(z.strictObject({ run: text, why: text })).min(1),
  /** How many runs of the table it holds for, and how that was checked. */
  extent: text,
  exit: z.enum(retroExits),
  /** The guidance for the job, what should have come out, or what is missing. */
  proposal: text,
  /** The number that shows later whether what it asks for has helped. */
  success: SuccessSchema,
});
export type Finding = z.infer<typeof FindingSchema>;

export const RetroOutputSchema = z.strictObject({
  outcome: z.enum(["findings", "nothing"]),
  reason: text,
  findings: z.array(FindingSchema).max(maximumFindings),
});
export type RetroOutput = z.infer<typeof RetroOutputSchema>;

/** The exits a kind of job or task has: only a job that evals measure can be tuned. */
export function exitsOf(topic: RetroSubject): readonly RetroExit[] {
  const isMeasured = (evaluatedJobKinds as readonly string[]).includes(topic);
  return retroExits.filter((exit) => exit !== "tuning" || isMeasured);
}

/** Why an answer cannot be taken; empty when it can. `rows` are the table's, by their names. */
export function validateRetro(
  output: RetroOutput,
  topic: RetroSubject,
  rows: ReadonlyMap<string, Row>,
): string[] {
  const { outcome, findings } = output;
  if (outcome === "nothing")
    return findings.length === 0 ? [] : ["the outcome is nothing, but there are findings"];
  if (findings.length === 0) return ["the outcome is findings, but there are none"];
  const exits = exitsOf(topic);
  return findings.flatMap((finding) => {
    const names = finding.runs.map((shown) => shown.run);
    const where = `finding "${finding.title}"`;
    return [
      ...names
        .filter((name) => !rows.has(name))
        .map((name) => `${where} names ${name}, which the table does not have`),
      ...(new Set(names).size === names.length ? [] : [`${where} names one twice`]),
      ...(exits.includes(finding.exit)
        ? []
        : [`${where} goes to ${finding.exit}; ${topic} only has ${exits.join(", ")}`]),
      ...successErrors(
        finding.success,
        [...rows.values()],
        names.flatMap((name) => rows.get(name) ?? []),
      ).map((error) => `the success of ${where} cannot be measured: ${error}`),
    ];
  });
}

const StoredFindingSchema = FindingSchema.extend({
  /** Null for a finding from before findings had a measure. */
  success: MeasuredSuccessSchema.nullable(),
});
export type StoredFinding = z.infer<typeof StoredFindingSchema>;

const StoredAnswerSchema = RetroOutputSchema.extend({
  findings: z.array(StoredFindingSchema).max(maximumFindings),
});

const common = {
  retroId: z.string().regex(/^retro-/),
  /** A try on chosen runs or with another model: the next retro of the kind ignores it. */
  trial: z.boolean(),
  endedUtc: z.string(),
  /** The eval record of the retro's own job. */
  record: z.string().min(1),
  /** When the last run or task finished that counted: the next retro starts after it. */
  lastUtc: z.string(),
  /** The runs or tasks until then that had not ended, which the next retro still takes. */
  open: z.array(z.string()),
  /** The eval records, or tasks, of the table's rows, by their names there. */
  runs: z.record(z.string(), z.string()),
  /** The names of those it was given in full. */
  read: z.array(z.string()),
};

/** Answers from before findings had a measure. */
const FirstAnswerSchema = RetroOutputSchema.extend({
  findings: z.array(FindingSchema.omit({ success: true })),
}).transform(({ findings, ...rest }) => ({
  ...rest,
  findings: findings.map((finding) => ({ ...finding, success: null })),
}));

/** The form from before tasks had retros. */
const FirstDocumentSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    jobKind: z.enum(jobKinds),
    ...common,
    answer: FirstAnswerSchema,
  })
  .transform(({ jobKind, ...rest }) => ({ ...rest, schemaVersion: 4 as const, topic: jobKind }));

/** The form from before findings had a measure. */
const SecondDocumentSchema = z
  .strictObject({
    schemaVersion: z.literal(2),
    topic: z.enum(retroTopics),
    ...common,
    answer: FirstAnswerSchema,
  })
  .transform((retro) => ({ ...retro, schemaVersion: 4 as const }));

const TopicSchema = z.union([
  z.enum(retroTopics),
  z.templateLiteral(["goal:", z.string().min(1)]),
]);

const ThirdFindingSchema = FindingSchema.extend({
  success: MeasuredSuccessSchema.omit({ guard: true }).nullable(),
}).transform(({ success, ...rest }) => ({
  ...rest,
  success: success === null ? null : { ...success, guard: null },
}));

/** The form from before a measure said what must not get worse. */
const ThirdDocumentSchema = z
  .strictObject({
    schemaVersion: z.literal(3),
    topic: TopicSchema,
    ...common,
    answer: RetroOutputSchema.extend({ findings: z.array(ThirdFindingSchema) }),
  })
  .transform((retro) => ({ ...retro, schemaVersion: 4 as const }));

/** `retro.json` of a retro: what it looked at and what it found. */
export const RetroDocumentSchema = z.union([
  z.strictObject({
    schemaVersion: z.literal(4),
    topic: TopicSchema,
    ...common,
    answer: StoredAnswerSchema,
  }),
  ThirdDocumentSchema,
  SecondDocumentSchema,
  FirstDocumentSchema,
]);
export type RetroDocument = z.infer<typeof RetroDocumentSchema>;

import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readDocument } from "../steps/read-document.js";
import { SetupError } from "../host/setup-error.js";
import { progressLines, readGoalEvidence, type GoalEvidence } from "./goal-evidence.js";
import { attributions, readResults } from "../widening/attribution.js";
import { withoutPaths } from "./without-paths.js";

/** A capture the full check did not find equal, although it let the fix pass. */
export type Leftover = { readonly case: string; readonly capture: string; readonly attribution: string };

/** What a pull request says of a fix, from the documents of the thread that made it. */
export type FixEvidence = {
  /** The hypothesis the fix was made from; null for a change that no diagnosis led to. */
  readonly claim: string | null;
  readonly summary: string;
  /** The model of each step, in the order of the steps; null when its record names none. */
  readonly models: readonly { readonly step: string; readonly model: string | null }[];
  readonly targets: readonly string[];
  readonly cases: number;
  readonly compared: number;
  /** Captures that matched only when their case was captured again. */
  readonly cleared: number;
  readonly leftovers: readonly Leftover[];
  /** For a step toward a goal instead of a fix. */
  readonly goal?: GoalEvidence;
};

const JobSchema = z.object({ recordId: z.string(), model: z.string().nullable() });
const DiagnosisSchema = z.object({
  clusters: z.array(z.object({
    clusterId: z.string(),
    hypotheses: z.array(z.object({
      hypothesis: JobSchema.extend({ output: z.object({ explanation: z.object({ claim: z.string() }).nullable() }) }).nullable(),
      challenge: JobSchema.nullable(),
    })),
  })),
});
const RepairSchema = z.object({ clusters: z.array(z.object({ clusterId: z.string(), records: z.array(z.string()) })) });
const WideningSchema = z.object({
  widenings: z.array(z.object({
    clusterId: z.string(), status: z.string(), archive: z.string(), targets: z.array(z.string()),
    goal: z.object({ summary: z.string() }).optional(),
    levels: z.array(z.object({
      level: z.string(), cases: z.array(z.string()), run: z.object({ passed: z.number(), failed: z.number() }).nullable(),
      findings: z.array(z.object({ case: z.string(), capture: z.string(), attribution: z.enum(attributions), clearedBy: z.string().optional() })),
    })),
  })),
});
const AttemptSchema = z.object({
  recordId: z.string(), hypothesisRecord: z.string().nullish(), agent: z.object({ model: z.string().nullable() }), answer: z.object({ summary: z.string() }),
});

function only<T extends { readonly clusterId: string }>(items: readonly T[], clusterId: string, what: string): T {
  const found = items.find((item) => item.clusterId === clusterId);
  if (found === undefined) throw new SetupError(`The thread's ${what} has no cluster ${clusterId}.`);
  return found;
}

/** Reads what a thread recorded of the fix of `clusterId`; `modelOf` gives the model of a job's record. */
export async function readFixEvidence(threadFolder: string, clusterId: string, modelOf: (recordId: string) => Promise<string | null>): Promise<FixEvidence> {
  const widening = only(readDocument(join(threadFolder, "widening.json"), WideningSchema).widenings, clusterId, "widening.json");
  if (widening.status !== "promoted") throw new SetupError(`The widening of ${clusterId} is ${widening.status}, not promoted.`);
  if (widening.goal !== undefined) {
    const goal = readGoalEvidence(threadFolder, clusterId);
    return { claim: null, summary: widening.goal.summary, models: goal.models, targets: [], ...comparison(widening), goal };
  }
  const attempt = readDocument(join(widening.archive, "attempt.json"), AttemptSchema);
  const diagnosisPath = join(threadFolder, "diagnosis.json");
  const diagnosis = existsSync(diagnosisPath) ? readDocument(diagnosisPath, DiagnosisSchema).clusters.find((item) => item.clusterId === clusterId) : undefined;
  const variant = diagnosis?.hypotheses.find((item) => item.hypothesis?.recordId === attempt.hypothesisRecord);
  if (diagnosis !== undefined && variant?.hypothesis == null) throw new SetupError(`The thread's diagnosis.json has no hypothesis ${attempt.hypothesisRecord}.`);
  const reviews = only(readDocument(join(threadFolder, "repair.json"), RepairSchema).clusters, clusterId, "repair.json").records
    .filter((record) => /^\/review-\d+$/.test(record.startsWith(attempt.recordId) ? record.slice(attempt.recordId.length) : ""));
  const models: { step: string; model: string | null }[] = [
    ...(variant?.hypothesis == null ? [] : [{ step: "Found the cause", model: variant.hypothesis.model }]),
    ...(variant?.challenge == null ? [] : [{ step: "Challenged it", model: variant.challenge.model }]),
    { step: "Wrote the change", model: attempt.agent.model },
  ];
  for (const [index, record] of reviews.entries()) models.push({ step: reviews.length === 1 ? "Reviewed it" : `Reviewed it, round ${index + 1}`, model: await modelOf(record) });
  return {
    claim: variant?.hypothesis?.output.explanation?.claim ?? null, summary: attempt.answer.summary, models, targets: widening.targets,
    ...comparison(widening),
  };
}

/** What the levels after the narrow one, whose captures are captured again with their characters, compared and found. */
function comparison(widening: z.infer<typeof WideningSchema>["widenings"][number]): Pick<FixEvidence, "cases" | "compared" | "cleared" | "leftovers"> {
  const levels = widening.levels.filter((level) => level.level !== "narrow" && level.run !== null);
  // A capture that a retake did not show to be broken either matched there, or differed only as before the fix.
  const findings = levels.flatMap((level) => level.findings).map((finding) => ({
    ...finding, cleared: finding.attribution === "not-reproduced" && finding.clearedBy !== undefined
      && readResults(finding.clearedBy).results.some((row) => row.case === finding.case && row.capture === finding.capture && row.passed),
  }));
  return {
    cases: levels.reduce((sum, level) => sum + level.cases.length, 0),
    compared: levels.reduce((sum, level) => sum + level.run!.passed + level.run!.failed, 0),
    cleared: findings.filter((finding) => finding.cleared).length,
    leftovers: findings.filter((finding) => !finding.cleared).map((finding) => ({
      case: finding.case, capture: finding.capture, attribution: finding.attribution === "not-reproduced" ? "differs as before when captured again" : finding.attribution,
    })),
  };
}

const markerPattern = /^<!-- parity-loop-fix: (\S+) -->/;

/** The fix a pull request's first line names, or null. */
export function markedFix(body: string): string | null {
  return markerPattern.exec(body)?.[1] ?? null;
}

/** Untrusted text as a code block, where it mentions nobody and formats nothing, wrapped so that it needs no scrolling. */
export function quoted(text: string): string {
  const lines = withoutPaths(text).split(/\r?\n/).flatMap((line) => {
    const wrapped: string[] = [];
    let current = "";
    for (const word of line.split(" ")) {
      if (current.length > 0 && current.length + 1 + word.length > 100) {
        wrapped.push(current);
        current = word;
      } else current = current.length === 0 ? word : `${current} ${word}`;
    }
    return [...wrapped, current];
  });
  const fence = "`".repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((run) => run[0].length + 1)));
  return `${fence}text\n${lines.join("\n")}\n${fence}`;
}

const listed = 20;

/** At most `listed` items as a list, with how many more there are. */
function list(items: readonly string[]): string[] {
  return [...items.slice(0, listed).map((item) => `- \`${item.replaceAll("`", "'")}\``), ...(items.length > listed ? [`- and ${items.length - listed} more`] : [])];
}

/** The description of a fix's pull request; its first line names the fix. */
export function describeFix(fix: string, evidence: FixEvidence): string {
  const { compared, cleared, leftovers } = evidence;
  const what = evidence.goal === undefined ? "fix" : "change";
  return [
    `<!-- parity-loop-fix: ${fix} -->`,
    `**The parity loop made this ${what}, opened this pull request and merges it once CI passes. Nobody edited the ${what} by hand.**`,
    ...(evidence.goal === undefined ? [] : ["", `A step toward the goal "${evidence.goal.title}".`]),
    ...(evidence.claim === null ? [] : ["", "## Cause", "", quoted(evidence.claim)]),
    "", "## Change", "", quoted(evidence.summary),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...evidence.models.map(({ step, model }) => `| ${step} | ${model ?? "not recorded"} |`),
    ...(evidence.goal === undefined ? [] : ["", "## Progress", "", ...progressLines(evidence.goal)]),
    "", "## Verification", "",
    `The loop compared the released app with the ${evidence.goal === undefined ? "fixed" : "changed"} one in ${evidence.cases} cases, ${compared} captures: ${compared - cleared - leftovers.length} matched at once, `
      + `${cleared} matched when the case was captured again, ${leftovers.length} still differ.`,
    ...(leftovers.length === 0 ? [] : [
      "", `These differed before the ${what} too. \`improved\` means that the size is right now, \`pre-existing\` that nothing changed:`, "",
      ...list(leftovers.map((item) => `${item.case}/${item.capture}: ${item.attribution}`)),
    ]),
    ...(evidence.targets.length === 0 ? [] : ["", "The fix was made for these captures:", "", ...list(evidence.targets)]),
    "", `Fix \`${fix}\`.`, "",
  ].join("\n");
}

import { join } from "node:path";
import type { EvaluatedJobKind } from "../evals/evaluated-job-kinds.js";
import { SetupError } from "../host/setup-error.js";
import { entryName } from "../tuning/activation.js";
import type { ActiveFile, ComparisonSummary } from "../tuning/active-configuration.js";
import { candidatesFolder, readCandidate } from "../tuning/candidates.js";
import { readCycle, type Cycle } from "../tuning/cycle.js";
import { runState } from "../tuning/development.js";
import type { Tuning } from "../tuning/tuning.js";
import { quoted } from "./fix-evidence.js";
import { namesOne, privateText } from "./private-text.js";

/** What a pull request says of a tuning, from the documents of its cycle. */
export type TuningEvidence = {
  readonly jobKind: EvaluatedJobKind;
  readonly outcome: Exclude<Cycle["outcome"], "running">;
  readonly reasons: readonly string[];
  /** The configuration that saw the test items; null when none did. */
  readonly candidate: { readonly tuning: Tuning; readonly rationale: string } | null;
  readonly development: ComparisonSummary | null;
  readonly test: ComparisonSummary | null;
  readonly models: readonly { readonly step: string; readonly model: string | null }[];
};

export async function readTuningEvidence(evalsFolder: string, cycleId: string, modelOf: (recordId: string) => Promise<string | null>): Promise<TuningEvidence> {
  const cycle = readCycle(evalsFolder, cycleId);
  if (cycle.outcome === "running") throw new SetupError(`The tuning cycle ${cycleId} has not ended.`);
  const selected = cycle.proposals.find((item) => item.candidate !== null && item.candidate === cycle.selected);
  const candidate = selected === undefined ? null : readCandidate(candidatesFolder(evalsFolder), selected.candidate!);
  const measured = cycle.baseline === null ? null : runState(join(evalsFolder, "runs", cycle.baseline)).settings.choice.model;
  return {
    jobKind: cycle.jobKind, outcome: cycle.outcome, reasons: cycle.reasons, development: selected?.development ?? null, test: cycle.activation?.comparison ?? null,
    candidate: candidate === null ? null : { tuning: candidate.tuning, rationale: candidate.rationale ?? "" },
    models: [...(selected === undefined ? [] : [{ step: "Proposed the change", model: await modelOf(selected.record) }]), { step: "Was measured with and without it", model: measured }],
  };
}

const markerPattern = /^<!-- parity-loop-tuning: (\S+) -->/;

/** The tuning cycle a pull request's first line names, or null. */
export function markedTuning(body: string): string | null {
  return markerPattern.exec(body)?.[1] ?? null;
}

/** Why a text must not be published, or null. `names` are the machine's and its user's. */
export function unpublishable(text: string, names: readonly string[]): string | null {
  const found = privateText(text);
  if (found !== null) return `it holds ${found}`;
  return namesOne(text, names) ? "it names this machine or its user" : null;
}

function shown(text: string, names: readonly string[]): string {
  const reason = unpublishable(text, names);
  return reason === null ? quoted(text) : `Not shown: ${reason}.`;
}

/** What a pull request brings: whether a configuration comes into use, and what was kept back. */
export type PublishedPart = { readonly configured: boolean; readonly withheld: readonly string[] };

const keptBack = ({ withheld }: PublishedPart) => (withheld.length === 0 ? [] : ["", "## Not in this pull request", "", quoted(withheld.map((item) => `- ${item}`).join("\n"))]);
const introduction = "**The parity loop tuned one of its own prompts, opened this pull request and merges it once CI passes. Nobody edited it by hand.**";

export function tuningTitle({ jobKind, outcome }: TuningEvidence, { configured }: PublishedPart): string {
  if (configured) return `Loop tuning: new guidance for the ${jobKind} prompt`;
  return outcome === "activated" ? `Loop tuning: record a ${jobKind} trial` : `Loop tuning: record a ${jobKind} trial that was not taken`;
}

/** The title and description for configurations that changed without a tuning, such as a rollback. */
export function describeState(name: string, files: readonly ActiveFile[], part: PublishedPart): { readonly title: string; readonly body: string } {
  return {
    title: `Loop tuning: use ${files.map((file) => `${entryName(file.active)} for ${file.jobKind}`).join(" and ")}`,
    body: [
      `<!-- parity-loop-tuning: ${name} -->`, "**The parity loop opened this pull request and merges it once CI passes. It brings what changed in the loop's folder after its last tuning.**",
      ...files.flatMap((file) => ["", `\`${file.jobKind}\` now uses ${entryName(file.active)}.`, ...file.rolledBack.map((entry) => `- Rolled back on ${entry.rolledBackUtc}: ${entryName(entry)}`)]),
      ...keptBack(part), "",
    ].join("\n"),
  };
}

function measured(name: string, comparison: ComparisonSummary | null): string {
  if (comparison === null) return `| ${name} | | not measured | |`;
  const interval = comparison.interval === null ? "too few to tell" : `${comparison.interval.low.toFixed(3)} to ${comparison.interval.high.toFixed(3)}`;
  return `| ${name} | ${comparison.pairs} | ${comparison.meanDifference?.toFixed(3) ?? "not measured"} | ${interval} |`;
}

/** The description of a tuning's pull request; its first line names the cycle. */
export function describeTuning(cycle: string, evidence: TuningEvidence, part: PublishedPart, names: readonly string[]): string {
  const { candidate, jobKind } = evidence;
  const metric = evidence.development?.metric ?? evidence.test?.metric;
  return [
    `<!-- parity-loop-tuning: ${cycle} -->`,
    introduction, "",
    part.configured ? `The loop uses this for its \`${jobKind}\` jobs from now on.` : `Nothing in use changes. The trial used up test items, which the ledger has to remember so that they are not worn out.`,
    ...(evidence.reasons.length === 0 ? [] : ["", "## Why it was not taken", "", shown(evidence.reasons.join("\n"), names)]),
    ...(candidate === null ? [] : [
      "", "## Change", "", shown([...candidate.tuning.guidance.map((line) => `- ${line}`), `The job's context is ${candidate.tuning.context === "inline" ? "printed in the prompt" : "read from a file"}.`].join("\n"), names),
      ...(candidate.rationale.length === 0 ? [] : ["", "The reason its author gave:", "", shown(candidate.rationale, names)]),
    ]),
    ...(metric === undefined ? [] : ["", "## Measurement", "", `Compared with the prompt in use, by \`${metric}\`, on the same recorded jobs:`, "",
      "| Items | Pairs | Mean difference | 95% interval |", "|---|---|---|---|", measured("Seen by the author", evidence.development), measured("Not seen by the author", evidence.test)]),
    ...keptBack(part),
    "", "## Who did what", "", "| Step | Model |", "|---|---|", ...evidence.models.map(({ step, model }) => `| ${step} | ${model ?? "not recorded"} |`),
    "", `Cycle \`${cycle}\`.`, "",
  ].join("\n");
}

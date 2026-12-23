import type { z } from "zod";
import { CertificateSchema, type Certificate } from "../evals/certificate.js";
import { evaluatedJobKinds, promptVersions, type EvaluatedJobKind } from "../evals/evaluated-job-kinds.js";
import { metricsOfJobKind } from "../evals/metrics.js";
import { SetupError } from "../host/setup-error.js";
import { documentText } from "../discovery/registry.js";
import { ActiveFileSchema, type ActiveFile, type Entry } from "./active-configuration.js";
import { passesDevelopmentGate } from "./development.js";
import { defaultMaximumExposures, LedgerSchema, type Exposure, type Ledger } from "./holdout.js";
import { staleness, tunedPromptVersion, tuningId, type Tuning } from "./tuning.js";

/** Where the repository keeps the files of tuning, and nothing else a tuning may change. */
export const committedTuningPaths = {
  ledger: "workflow/evals/tuning/holdout.json",
  active: (jobKind: EvaluatedJobKind) => `workflow/evals/tuning/active/${jobKind}.json`,
  certificate: (jobKind: EvaluatedJobKind) => `workflow/evals/certificates/${jobKind}.json`,
};

export const tuningPaths: readonly string[] = [committedTuningPaths.ledger, ...evaluatedJobKinds.flatMap((jobKind) => [committedTuningPaths.active(jobKind), committedTuningPaths.certificate(jobKind)])];

type Evidence = NonNullable<Entry["evidence"]>;

/** The text of a file of the repository, null when it does not exist. */
export type ReadCommitted = (path: string) => string | null;

function read<T>(readText: ReadCommitted, path: string, schema: z.ZodType<T>): T | null {
  const text = readText(path);
  if (text === null) return null;
  const parsed = schema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new SetupError(`${path} is no valid document of tuning.`);
  return parsed.data;
}

export const committedLedger = (readText: ReadCommitted): Ledger => read(readText, committedTuningPaths.ledger, LedgerSchema) ?? { schemaVersion: 1, exposures: [] };
export const committedActive = (readText: ReadCommitted, jobKind: EvaluatedJobKind): ActiveFile | null => read(readText, committedTuningPaths.active(jobKind), ActiveFileSchema);

/** Why a certificate does not cover a configuration as it was measured, or null. `eval certify` may have issued it later, for another run, metric or rate. */
function certificateProblem(jobKind: EvaluatedJobKind, tuning: Tuning, evidence: Evidence, certificate: Certificate | null): string | null {
  if (certificate === null) return "is missing";
  if (certificate.jobKind !== jobKind || certificate.promptVersion !== tunedPromptVersion(promptVersions[jobKind], tuning)) return "is of another prompt";
  if (!(metricsOfJobKind[jobKind] as readonly string[]).includes(certificate.metric)) return `is on ${certificate.metric}, which ${jobKind} is not measured by`;
  if (certificate.interval.low < certificate.thresholds.minPass) return "does not meet its rate";
  return certificate.run === evidence.test.candidate && certificate.dataset.hash !== evidence.datasetHash ? "is of another dataset" : null;
}

/** Why a configuration in use is not what its own evidence allows. */
function entryProblems(jobKind: EvaluatedJobKind, { tuning, evidence, certificate }: Entry, ledger: Ledger): string[] {
  if (tuning === null) return [];
  const id = tuningId(tuning);
  const problems: string[] = [];
  const stale = staleness(tuning);
  if (tuning.jobKind !== jobKind) problems.push(`${id} is a configuration of ${tuning.jobKind}`);
  if (stale !== null) problems.push(stale);
  if (evidence === null) return [...problems, `${id} is in use without evidence`];
  const { development, test } = evidence;
  if (!(metricsOfJobKind[jobKind] as readonly string[]).includes(test.metric) || development.metric !== test.metric) problems.push(`${id} was not measured on one metric of ${jobKind}`);
  if (!passesDevelopmentGate(development)) problems.push(`${id} was no better on development`);
  if (test.verdict === "worse" || test.unpaired > 0 || test.pairs === 0) problems.push(`${id} was worse, or not compared, on the test items`);
  const covered = certificateProblem(jobKind, tuning, evidence, certificate);
  if (covered !== null) problems.push(`the certificate of ${id} ${covered}`);
  const exposure = ledger.exposures.find((item) => item.jobKind === jobKind && item.candidate === id && item.testRun === test.candidate);
  if (exposure === undefined) return [...problems, `the ledger lacks the test run of ${id}`];
  const before = ledger.exposures.filter((item) => item !== exposure && item.jobKind === jobKind && item.exposedUtc < exposure.exposedUtc && item.testItems.some((name) => exposure.testItems.includes(name)));
  if (before.length >= defaultMaximumExposures) problems.push(`${id} was measured on test items that ${before.length} candidates had seen before`);
  return problems;
}

function jobKindProblems(readText: ReadCommitted, jobKind: EvaluatedJobKind): string[] {
  const active = committedActive(readText, jobKind);
  const path = committedTuningPaths.certificate(jobKind);
  const certificate = read(readText, path, CertificateSchema);
  const problems = active === null ? [] : [...(active.jobKind === jobKind ? [] : [`${committedTuningPaths.active(jobKind)} is of ${active.jobKind}`]), ...entryProblems(jobKind, active.active, committedLedger(readText))];
  if (active !== null && active.active.tuning !== null && active.active.evidence !== null) {
    const covered = certificateProblem(jobKind, active.active.tuning, active.active.evidence, certificate);
    return covered === null ? problems : [...problems, `${path} ${covered}`];
  }
  // One of the code's prompt may be of an earlier version: a run then refuses it.
  const isTuned = certificate !== null && certificate.promptVersion.includes("+");
  return isTuned || (certificate !== null && certificate.jobKind !== jobKind) ? [...problems, `${path} is of a prompt that is not in use`] : problems;
}

/**
 * Why the committed tuning files do not hold together: a configuration in use without the measurement that allows it, or a
 * certificate that is not its own. It checks what the files say of the measurement; the measurement itself is on the
 * machine that made it.
 */
export const tuningProblems = (readText: ReadCommitted): string[] => evaluatedJobKinds.flatMap((jobKind) => jobKindProblems(readText, jobKind));

/** A configuration's use by a job kind: the same configuration activated again is another. */
export const useOf = (entry: Entry): string | null => (entry.tuning === null ? null : `${tuningId(entry.tuning)} of ${entry.activatedUtc}`);

const rollbackOf = (entry: ActiveFile["rolledBack"][number]): string => `the rollback of ${useOf(entry) ?? "the code's prompt"} at ${entry.rolledBackUtc}`;

/** What happened to a job kind's configurations: each that came into use, and each that was rolled back. */
export function eventsOf(file: ActiveFile | null): Set<string> {
  if (file === null) return new Set();
  const used = [file.active, ...file.history, ...file.rolledBack].map(useOf).filter((use) => use !== null);
  return new Set([...used, ...file.rolledBack.map(rollbackOf)]);
}

/** The events a file's present state rests on: a configuration that was rolled back no longer counts, its rollback does. */
function basisOf(file: ActiveFile): string[] {
  return [...[file.active, ...file.history].map(useOf).filter((use) => use !== null), ...file.rolledBack.map(rollbackOf)];
}

/** The files to publish, null for one to remove, the events of configurations they bring, and what stays unpublished with its reasons. */
export type TuningFiles = { readonly files: ReadonlyMap<string, string | null>; readonly events: readonly string[]; readonly withheld: readonly string[] };

export const withheldConfiguration = (jobKind: EvaluatedJobKind, reasons: readonly string[]): string => `the ${jobKind} configuration: ${[...new Set(reasons)].join("; ")}`;

/** What limits the publication of a state: why a part of the documents must not be published, and the events no published state may rest on. */
export type TuningLimits = { readonly refuse: (part: Exposure | ActiveFile | Certificate) => string | null; readonly refused: ReadonlyMap<string, string> };

/**
 * What `base` lacks of the tuning files `state`: every exposure of the ledger, and the configurations of `jobKinds`, each
 * with its certificate, when `state` knows all that happened to it at `base` and more, rests on nothing refused (it was
 * measured against that), and the result holds together.
 */
export function missingTuning(base: ReadCommitted, state: ReadCommitted, jobKinds: readonly EvaluatedJobKind[], { refuse, refused }: TuningLimits): TuningFiles {
  const files = new Map<string, string | null>();
  const events: string[] = [];
  const withheld: string[] = [];
  const ledger = committedLedger(base);
  const added = committedLedger(state).exposures.filter((item) => {
    if (ledger.exposures.some((known) => known.testRun === item.testRun)) return false;
    const reason = refuse(item);
    if (reason !== null) withheld.push(`the ledger's test run ${item.testRun}: ${reason}`);
    return reason === null;
  });
  if (added.length > 0) files.set(committedTuningPaths.ledger, documentText(LedgerSchema.parse({ ...ledger, exposures: [...ledger.exposures, ...added] })));
  for (const jobKind of jobKinds) {
    const paths = [committedTuningPaths.active(jobKind), committedTuningPaths.certificate(jobKind)];
    const active = committedActive(state, jobKind);
    const [before, after] = [eventsOf(committedActive(base, jobKind)), eventsOf(active)];
    if (active === null || [...after].every((event) => before.has(event))) continue;
    const pair = new Map(paths.map((path) => [path, state(path)]));
    const result: ReadCommitted = (path) => (pair.has(path) ? pair.get(path)! : files.get(path) ?? base(path));
    const certificate = read(state, paths[1]!, CertificateSchema);
    const unknown = [...before].filter((event) => !after.has(event));
    const reasons = [
      ...(unknown.length === 0 ? [] : [`the loop's branch lacks ${unknown.join(", ")}`]),
      ...basisOf(active).flatMap((event) => refused.get(event) ?? []),
      ...[active, certificate].flatMap((part) => (part === null ? [] : [refuse(part)])).filter((reason) => reason !== null),
      ...jobKindProblems(result, jobKind),
    ];
    if (reasons.length > 0) withheld.push(withheldConfiguration(jobKind, reasons));
    else {
      for (const [path, text] of pair) if (text !== base(path)) files.set(path, text);
      events.push(...[...after].filter((event) => !before.has(event)));
    }
  }
  return { files, events, withheld };
}

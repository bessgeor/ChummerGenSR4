import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { canonicalJson } from "../diagnosis/context.js";
import { acquireExclusiveLock } from "../host/exclusive-lock.js";
import { SetupError } from "../host/setup-error.js";
import { sha256Text } from "../steps/fingerprint.js";
import type { RankContext } from "./discovery-context.js";
import type { DiscoveryPaths } from "./discovery-paths.js";
import type { CarriedVerdict } from "./discovery-state.js";
import { planActionTypes, RankOutputSchema, type Ranking } from "./job-schemas.js";
import { validateRank } from "./validation.js";

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** The latest verdict a registered discovery's rank job gave a target, with the key of what that job saw of it. */
const VerdictSchema = z.strictObject({
  key: sha256,
  ranking: RankOutputSchema.shape.rankings.element,
  /** The record of the rank job that judged it, and the discovery thread that registered it. */
  recordId: z.string().min(1),
  thread: z.string().min(1),
  judgedUtc: z.string().min(1),
});
export type RankVerdict = z.infer<typeof VerdictSchema>;

/** `out/discovery/rank-verdicts.json`: one verdict per target, by target ID. */
const RankVerdictsDocumentSchema = z.strictObject({ schemaVersion: z.literal(1), verdicts: z.record(z.string().min(1), VerdictSchema) });
export type RankVerdictsDocument = z.infer<typeof RankVerdictsDocumentSchema>;

export type RankVerdictPaths = { readonly file: string; readonly lock: string };

export function rankVerdictPaths(folders: Pick<DiscoveryPaths, "root">): RankVerdictPaths {
  return { file: join(folders.root, "rank-verdicts.json"), lock: join(folders.root, "rank-verdicts.lock") };
}

/** The verdicts file, or an empty document when it does not exist; one that cannot be read or breaks its schema is a setup error. */
export function readRankVerdicts(file: string): RankVerdictsDocument {
  if (!existsSync(file)) return { schemaVersion: 1, verdicts: {} };
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new SetupError(`The rank verdicts file ${file} cannot be read (deleting it costs one full rank): ${(error as Error).message}`);
  }
  const parsed = RankVerdictsDocumentSchema.safeParse(value);
  if (!parsed.success) throw new SetupError(`The rank verdicts file ${file} is invalid (deleting it costs one full rank): ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** How long a change of the verdicts file waits for another discovery's, which holds the lock for one read and one write. */
const lockWaitMilliseconds = 5000;

/** Replaces the verdicts of the given targets while holding the file's lock, and writes the file with its targets in key order. */
export function recordRankVerdicts(paths: RankVerdictPaths, verdicts: Readonly<Record<string, RankVerdict>>): void {
  const release = acquireExclusiveLock(paths.lock, "Another discovery is changing the rank verdicts file", lockWaitMilliseconds);
  try {
    const merged = { ...readRankVerdicts(paths.file).verdicts, ...verdicts };
    const sorted = RankVerdictsDocumentSchema.parse({ schemaVersion: 1, verdicts: Object.fromEntries(Object.keys(merged).sort().map((id) => [id, merged[id]!])) });
    mkdirSync(dirname(paths.file), { recursive: true });
    writeFileSync(`${paths.file}.tmp`, `${JSON.stringify(sorted, null, 2)}\n`);
    renameSync(`${paths.file}.tmp`, paths.file);
  } finally {
    release();
  }
}

/** What answers a rank job, beside its context. */
export type RankBasis = {
  readonly promptVersion: string;
  readonly agent: { readonly provider: string; readonly model: string | null; readonly effort: string };
};

/**
 * The key of each target of a rank context: a hash of what its rank job sees of that target. The baseline thread, the commit and
 * everything about other targets are left out, so a later thread gets the same key while nothing the verdict depends on changed.
 */
export function rankVerdictKeys(context: RankContext, basis: RankBasis): Record<string, string> {
  const { provider, model, effort } = basis.agent;
  return Object.fromEntries(context.targets.map((target) => [target.id, sha256Text(canonicalJson({
    keyVersion: 1, promptVersion: basis.promptVersion, agent: { provider, model, effort }, planActionTypes,
    sourceSha256: context.sourceSha256, sourceIdentity: context.source.identity, tabTexts: context.tabTexts, vocabulary: context.vocabulary.sha256,
    fixtures: context.fixtures, target, attempts: context.attempts[target.id] ?? [], priors: (context.priors ?? []).filter((prior) => prior.target === target.id),
  }))]));
}

/**
 * The stored verdicts that still hold for targets of a context: the same key, and a ranking the context would accept. An
 * `infeasible` verdict never holds: its target gets no scenario, so no attempt would change its key, and a wrong one would
 * stay and could leave the loop with nothing to try.
 */
export function carriedVerdicts(context: RankContext, keys: Readonly<Record<string, string>>, document: RankVerdictsDocument): Record<string, CarriedVerdict> {
  return Object.fromEntries(context.targets.flatMap((target): [string, CarriedVerdict][] => {
    const stored = document.verdicts[target.id];
    if (stored === undefined || stored.ranking.feasibility === "infeasible" || stored.key !== keys[target.id] || stored.ranking.targetId !== target.id) return [];
    if (validateRank({ rankings: [stored.ranking] }, { targets: [target], fixtures: context.fixtures }).length > 0) return [];
    return [[target.id, { ranking: stored.ranking, recordId: stored.recordId, judgedUtc: stored.judgedUtc, attempts: context.attempts[target.id] ?? [] }]];
  }));
}

/** The judged and the carried rankings in one list, by target ID. */
export function mergedRankings(judged: readonly Ranking[], carried: Readonly<Record<string, CarriedVerdict>>): Ranking[] {
  return [...judged, ...Object.values(carried).map((item) => item.ranking)].sort((left, right) => (left.targetId < right.targetId ? -1 : left.targetId > right.targetId ? 1 : 0));
}

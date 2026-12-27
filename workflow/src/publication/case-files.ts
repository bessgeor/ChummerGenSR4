import { posix } from "node:path";
import { z } from "zod";
import { canonicalJson } from "../diagnosis/context.js";
import { sortedAttempts } from "../discovery/attempts.js";
import { AttemptsDocumentSchema, type Attempt, type AttemptsDocument } from "../discovery/attempts-document.js";
import { admit, documentText, renderCaseFile } from "../discovery/registry.js";
import { RegistrySchema, type Registry, type RegistryEntry } from "../discovery/registry-document.js";
import type { BranchGit } from "../git/branch-git.js";
import { SetupError } from "../host/setup-error.js";
import { namesOne, privateText, textsOf } from "./private-text.js";

/** The three files a discovery writes, by their path in the repository. They belong together. */
export const caseFilePaths = { registry: "parity/discovery/registry.json", caseFile: "parity/cases/discovered.json", attempts: "parity/discovery/attempts.json" } as const;

/** What the three files hold; the case file is the registry's rendering. */
export type Cases = { readonly registry: Registry; readonly attempts: AttemptsDocument };

/** A discovery's cases a commit lacks, and those of its cases that must not be published. */
export type NewCases = {
  readonly discovery: string;
  readonly entries: readonly RegistryEntry[];
  readonly withheld: readonly { readonly case: string; readonly reason: string }[];
};

/** A JSON file of a commit, or null when it has none. */
export function parsedFile<T>(git: BranchGit, commit: string, path: string, schema: z.ZodType<T>): T | null {
  if (git(["ls-tree", commit, "--", `:(literal)${path}`]).trim().length === 0) return null;
  const result = schema.safeParse(JSON.parse(git(["cat-file", "blob", `${commit}:${path}`])));
  if (!result.success) throw new SetupError(`${path} at ${commit} is invalid: ${z.prettifyError(result.error)}`);
  return result.data;
}

/** The cases of a commit; one without the files has none, with the timings of `local`. */
export function casesAt(git: BranchGit, commit: string, local: Registry): Cases {
  const registry = parsedFile(git, commit, caseFilePaths.registry, RegistrySchema) ?? { ...local, entries: [] };
  if (registry.startupDelaySeconds !== local.startupDelaySeconds || registry.settleMilliseconds !== local.settleMilliseconds) {
    throw new SetupError(`The registry at ${commit} has other timings than the one here, so its cases were not proven alike.`);
  }
  return { registry, attempts: parsedFile(git, commit, caseFilePaths.attempts, AttemptsDocumentSchema) ?? { schemaVersion: 1, sources: {} } };
}

/** Whether `base` would take the entry: it lacks it, and has no newer one under its name or with its actions. */
function isNew(base: Registry, entry: RegistryEntry): boolean {
  const same = base.entries.filter((item) => item.case === entry.case || item.actionsSha256 === entry.actionsSha256);
  return same.every((item) => item.sourceSha256 !== entry.sourceSha256 && item.admittedUtc < entry.admittedUtc);
}

/** Why a case must not be published, or null. `names` are the machine's and its user's. */
function withholding(characters: ReadonlySet<string>, entry: RegistryEntry, names: readonly string[]): string | null {
  if (!characters.has(posix.normalize(posix.join("parity/cases", entry.fixture)))) return "its character is not in the repository";
  const found = textsOf(entry).map(privateText).find((kind) => kind !== null);
  if (found !== undefined) return `it holds ${found}`;
  return entry.actions.some((action) => action.type === "setValue" && namesOne(action.value, names)) ? "it types the name of this machine or its user" : null;
}

/** The cases of `local` that `commit`, holding `base`, lacks, by the discovery that admitted them, the oldest discovery first. */
export function newCases(git: BranchGit, commit: string, base: Cases, local: Cases, names: readonly string[]): NewCases[] {
  const discoveries = new Map<string, { entries: RegistryEntry[]; withheld: { case: string; reason: string }[] }>();
  const added = local.registry.entries.filter((entry) => isNew(base.registry, entry)).sort((left, right) => (left.admittedUtc < right.admittedUtc ? -1 : left.admittedUtc > right.admittedUtc ? 1 : 0));
  const characters = new Set(added.length === 0 ? [] : git(["ls-tree", "-r", "-z", "--name-only", commit, "--", "parity/fixtures/"]).split("\0"));
  for (const entry of added) {
    const { thread } = entry.provenance;
    const found = discoveries.get(thread) ?? { entries: [], withheld: [] };
    discoveries.set(thread, found);
    const reason = withholding(characters, entry, names);
    if (reason === null) found.entries.push(entry);
    else found.withheld.push({ case: entry.case, reason });
  }
  return [...discoveries].map(([discovery, found]) => ({ discovery, ...found }));
}

/**
 * The attempts a discovery's cases are published with: its own, and those of earlier discoveries that admitted nothing, which
 * get no pull request themselves. An attempt whose target would publish something private is left out.
 */
function attemptsOf(local: Cases, discovery: string): { source: string; target: string; attempt: Attempt }[] {
  const all = Object.entries(local.attempts.sources).flatMap(([source, targets]) =>
    Object.entries(targets).flatMap(([target, attempts]) => attempts.map((attempt) => ({ source, target, attempt }))));
  const until = all.filter(({ attempt }) => attempt.thread === discovery).map(({ attempt }) => attempt.attemptedUtc).sort().at(-1) ?? "";
  const admitting = new Set(local.registry.entries.map((entry) => entry.provenance.thread));
  return all.filter(({ target, attempt }) => privateText(target) === null && privateText(attempt.thread) === null
    && (attempt.thread === discovery || (!admitting.has(attempt.thread) && attempt.attemptedUtc < until)));
}

/** `base` with a discovery's new cases and attempts; nothing else of it changes but the entries of another source they replace. */
export function withCases(base: Cases, local: Cases, added: NewCases): Cases {
  const sources: Record<string, Record<string, Attempt[]>> = structuredClone(base.attempts.sources);
  for (const { source, target, attempt } of attemptsOf(local, added.discovery)) {
    const list = ((sources[source] ??= {})[target] ??= []);
    if (list.some((item) => canonicalJson(item) === canonicalJson(attempt))) continue;
    const later = list.findIndex((item) => item.attemptedUtc > attempt.attemptedUtc);
    list.splice(later < 0 ? list.length : later, 0, attempt);
  }
  return { registry: admit(base.registry, added.entries).registry, attempts: { schemaVersion: 1, sources } };
}

/** The three files as the discovery writes them, by path. */
export function caseFileTexts(cases: Cases): readonly (readonly [string, string])[] {
  return [
    [caseFilePaths.registry, documentText(RegistrySchema.parse(cases.registry))],
    [caseFilePaths.caseFile, documentText(renderCaseFile(cases.registry))],
    [caseFilePaths.attempts, documentText(sortedAttempts(AttemptsDocumentSchema.parse(cases.attempts)))],
  ];
}

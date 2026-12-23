import { createHash } from "node:crypto";
import type { BranchGit } from "../git/branch-git.js";
import { headBranch } from "../git/integration.js";
import { SetupError } from "../host/setup-error.js";
import { evaluatedJobKinds } from "../evals/evaluated-job-kinds.js";
import type { ActiveFile } from "../tuning/active-configuration.js";
import { committedActive, committedLedger, committedTuningPaths, missingTuning, tuningPaths, useOf, type ReadCommitted, type TuningFiles } from "../tuning/committed-tuning.js";
import { mergedTuningTrailer } from "../tuning/tuning-workspace.js";
import { isExpected, mergeOncePassed, NotMerged, StillWaiting, type MergeDependencies } from "./merge-once-passed.js";
import { pushedBranch, treeWith, withHead } from "./own-branch.js";
import { textsOf } from "./private-text.js";
import type { TuningsPublication } from "./publication-document.js";
import type { PullRequest } from "./pull-request-host.js";
import { describeState, describeTuning, markedTuning, tuningTitle, unpublishable, type PublishedPart, type TuningEvidence } from "./tuning-evidence.js";

type PublishedTuning = TuningsPublication["tunings"][number];

export type TuningPublicationDependencies = MergeDependencies & {
  readonly git: BranchGit;
  /** What the cycle recorded of itself on this machine. */
  readonly tuningEvidence: (cycle: string) => Promise<TuningEvidence>;
  /** The names of the machine and its user, which no guidance may hold. */
  readonly names: readonly string[];
  readonly log: (line: string) => void;
};

/** The tuning files as the loop's branch had them after a tuning, or has them now. */
type State = {
  /** The tuning's cycle, or `state-…` for the branch as it is. */
  readonly name: string;
  readonly isCycle: boolean;
  readonly files: ReadCommitted;
  /** The uses of a configuration that started with it. */
  readonly started: readonly string[];
};

function filesOf(git: BranchGit, tree: string): ReadCommitted {
  return (path) => (git(["ls-tree", tree, "--", `:(literal)${path}`]).trim().length === 0 ? null : git(["cat-file", "blob", `${tree}:${path}`]));
}

const activeFiles = (files: ReadCommitted): ActiveFile[] => evaluatedJobKinds.map((jobKind) => committedActive(files, jobKind)).filter((file) => file !== null);
const usesOf = (files: ReadCommitted): string[] => activeFiles(files).map((file) => useOf(file.active)).filter((use) => use !== null);
const testRuns = (files: ReadCommitted): string[] => committedLedger(files).exposures.map((item) => item.testRun);

/** The branch after each tuning `base` lacks and the branch still knows, oldest first, and as it is. */
function statesOf(git: BranchGit, base: string, branch: string): State[] {
  const now = filesOf(git, `refs/heads/${branch}`);
  const known = new Set(testRuns(now));
  const states = new Map<string, State>();
  const text = git(["log", "--topo-order", "--reverse", `--format=%H%x1f%P%x1f%(trailers:key=${mergedTuningTrailer},valueonly,separator=%x1d)`, `${base}..refs/heads/${branch}`]);
  for (const line of text.split(/\r?\n/)) {
    const [merge, parents, value] = line.split("\x1f");
    const name = value?.trim() ?? "";
    // A copy of a merge has one parent: nobody measured it where it is now.
    if (merge === undefined || name.length === 0 || parents?.split(" ")[1] === undefined || states.has(name)) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) throw new SetupError(`The commit ${merge} has the trailer ${mergedTuningTrailer}: ${name}, which names no cycle.`);
    const [before, files] = [filesOf(git, `${merge}^1`), filesOf(git, merge)];
    const earlier = testRuns(before);
    // Each tuning adds to the ledger; a branch that lost what it added had it reverted.
    if (!testRuns(files).some((run) => !earlier.includes(run) && known.has(run))) continue;
    states.set(name, { name, isCycle: true, files, started: usesOf(files).filter((use) => !usesOf(before).includes(use)) });
  }
  const configurations = tuningPaths.filter((path) => path !== committedTuningPaths.ledger).map(now);
  const name = `state-${createHash("sha256").update(JSON.stringify(configurations)).digest("hex").slice(0, 12)}`;
  return [...states.values(), { name, isCycle: false, files: now, started: usesOf(now) }];
}

/** Why a document of tuning must not be published, or null. `refused` are uses of a configuration that must not start on the default branch, with the reason. */
function refusal(part: object, names: readonly string[], refused: ReadonlyMap<string, string>): string | null {
  const found = textsOf(part).map((text) => unpublishable(text, [])).find((reason) => reason !== null);
  if (found !== undefined) return found;
  const active = "active" in part ? (part as ActiveFile) : null;
  // Only what was written in words can name somebody; an ID or a model can hold any word.
  const guidance = active === null ? ("tuning" in part ? [part as { tuning: { guidance: readonly string[] } }] : []) : [active.active, ...active.history, ...active.rolledBack];
  const words = [...guidance.flatMap((item) => item.tuning?.guidance ?? []), ...(active?.rolledBack.map((entry) => entry.reason ?? "") ?? [])];
  const named = words.map((text) => unpublishable(text, names)).find((reason) => reason !== null);
  return named ?? (active === null ? null : refused.get(useOf(active.active) ?? "") ?? null);
}

/** What the default branch lacks of a state; what changed only in the ledger is left to the next tuning when the state is no tuning's. */
function missing({ git, names }: TuningPublicationDependencies, state: State, base: string, refused: ReadonlyMap<string, string>): TuningFiles & PublishedPart {
  const { files, withheld } = missingTuning(filesOf(git, base), state.files, (part) => refusal(part, names, refused));
  const configured = [...files.keys()].some((path) => path !== committedTuningPaths.ledger);
  return { files: state.isCycle || configured ? files : new Map(), withheld, configured };
}

async function describe(dependencies: TuningPublicationDependencies, state: State, part: PublishedPart, files: TuningFiles["files"]): Promise<{ readonly title: string; readonly body: string }> {
  if (!state.isCycle) return describeState(state.name, activeFiles(state.files).filter((file) => files.has(committedTuningPaths.active(file.jobKind))), part);
  const evidence = await dependencies.tuningEvidence(state.name);
  return { title: tuningTitle(evidence, part), body: describeTuning(state.name, evidence, part, dependencies.names) };
}

/** Publishes one state, or returns null when the default branch lacks nothing of it that may be published. */
async function publishState(dependencies: TuningPublicationDependencies, state: State, refused: ReadonlyMap<string, string>, existing: PullRequest | null, baseBranch: string): Promise<{ readonly published: PublishedTuning; readonly waiting: boolean; readonly isRefused: boolean } | null> {
  const { git, host, log } = dependencies;
  let pullRequest = existing;
  let withheld: readonly string[] = [];
  const result = (status: PublishedTuning["status"], reason: string | null, waiting = false) => ({ published: { cycle: state.name, withheld: [...withheld], status, pullRequest: pullRequest?.url ?? null, reason }, waiting, isRefused: status === "not_merged" });
  try {
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const part = missing(dependencies, state, base, refused);
    withheld = part.withheld;
    if (part.files.size === 0) return withheld.length === 0 || !state.isCycle || existing?.state === "MERGED" ? null : { ...result("not_merged", "nothing of it may be published"), isRefused: false };
    if (existing !== null && existing.base !== baseBranch) throw new NotMerged(`its pull request is for the branch ${existing.base}`);
    if (existing?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
    if (existing?.state === "MERGED") throw new NotMerged(`its pull request was merged before, and ${baseBranch} lacks it`);
    const text = await describe(dependencies, state, part, part.files);
    await dependencies.sleep(0);
    const branch = `loop-tuning/${state.name}`;
    const { commit, updated } = pushedBranch(dependencies, {
      branch, what: "the tuning", reference: `refs/loop-tuning/${state.name}`,
      commit: (parents) => git(["commit-tree", treeWith(git, base, part.files), ...parents.flatMap((parent) => ["-p", parent]), "-F", "-"], { input: `${text.title}\n\nLoop-Tuning: ${state.name}\n` }).trim(),
      isOutdated: (pushed) => git(["diff-tree", "-r", "--name-only", pushed, treeWith(git, base, part.files), "--", ...tuningPaths]).trim().length > 0,
    }, base);
    if (pullRequest === null) pullRequest = host.open({ branch, base: baseBranch, ...text });
    else if (updated) host.describe(pullRequest.number, text);
    log(`Tuning ${state.name}: ${pullRequest.url} is open; waiting for CI.`);
    await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, commit));
    return result("merged", null);
  } catch (error) {
    if (!(error instanceof NotMerged || isExpected(error))) throw error;
    // While a pull request is open and may still be merged, or nobody knows, no other is opened.
    return result("not_merged", error.message, error instanceof StillWaiting || (pullRequest !== null && !(error instanceof NotMerged)));
  }
}

/**
 * Publishes what the loop's tunings changed and the remote's default branch lacks, oldest first, each as a pull request of
 * its own, merged once CI's `gate` passed on it before the next one is opened, and then what changed since, such as a
 * rollback. Only the ledger, the configurations in use and their certificates are read from the loop's branch. The ledger's
 * entries are published also when the configuration is not, and a tuning that is not merged keeps none after it back. What
 * fails is part of the result; only an interruption is an error.
 */
export async function publishTunings(dependencies: TuningPublicationDependencies): Promise<TuningsPublication> {
  const { git, host, log } = dependencies;
  const tunings: PublishedTuning[] = [];
  try {
    const { branch } = headBranch(git);
    if (branch === null) throw new SetupError("HEAD is detached, so there is no branch whose tunings could be published.");
    const baseBranch = host.defaultBranch();
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const states = statesOf(git, base, branch);
    const now = states.at(-1)!;
    const undone = activeFiles(now.files).flatMap((file) => file.rolledBack.map(useOf)).filter((use) => use !== null);
    const refused = new Map(undone.map((use) => [use, "it was rolled back since"]));
    if (states.every((state) => missing(dependencies, state, base, refused).files.size === 0 && !state.isCycle)) return { failure: null, tunings };
    const known = new Map<string, PullRequest>();
    // The newest first: a tuning keeps the one that was merged, else its newest.
    for (const item of host.list()) {
      const name = markedTuning(item.body);
      if (name !== null && (!known.has(name) || item.state === "MERGED")) known.set(name, item);
    }
    for (const state of states) {
      if (dependencies.stopRequested()) {
        log("Not every tuning is published yet: the loop was asked to stop.");
        break;
      }
      const outcome = await publishState(dependencies, state, refused, known.get(state.name) ?? null, baseBranch);
      if (outcome === null) continue;
      const { published } = outcome;
      tunings.push(published);
      for (const item of published.withheld) log(`Tuning ${state.name}: not published: ${item}.`);
      log(`Tuning ${state.name}: ${published.status === "merged" ? "merged" : "NOT merged"}${published.pullRequest === null ? "" : `, ${published.pullRequest}`}${published.reason === null ? "" : `; ${published.reason}`}.`);
      if (outcome.waiting) return { failure: null, tunings, waiting: true };
      // What was refused as one tuning is not brought in with another.
      if (outcome.isRefused) for (const use of state.started) refused.set(use, `the pull request of ${state.name} was not merged`);
    }
    return { failure: null, tunings };
  } catch (error) {
    if (!isExpected(error)) throw error;
    log(`The tunings were NOT published: ${error.message}`);
    return { failure: error.message, tunings };
  }
}

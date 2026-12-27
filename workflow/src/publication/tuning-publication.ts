import { createHash } from "node:crypto";
import { evolutionTrailer } from "../git/change-origin.js";
import type { BranchGit } from "../git/branch-git.js";
import { headBranch } from "../git/integration.js";
import { SetupError } from "../host/setup-error.js";
import { evaluatedJobKinds, type EvaluatedJobKind } from "../evals/evaluated-job-kinds.js";
import type { ActiveFile } from "../tuning/active-configuration.js";
import { committedActive, committedLedger, committedTuningPaths, eventsOf, missingTuning, tuningPaths, useOf, withheldConfiguration, type ReadCommitted, type TuningFiles } from "../tuning/committed-tuning.js";
import { mergedTuningTrailer } from "../tuning/tuning-workspace.js";
import { isExpected, mergeOncePassed, NotMerged, StillWaiting, type MergeDependencies } from "./merge-once-passed.js";
import { pushedBranch, treeWith, withHead } from "./own-branch.js";
import { textsOf } from "./private-text.js";
import type { TuningsPublication } from "./publication-document.js";
import type { PullRequest } from "./pull-request-host.js";
import { broughtEvents, describeState, describeTuning, markedTuning, tuningTitle, unpublishable, type PublishedPart, type TuningEvidence } from "./tuning-evidence.js";

type PublishedTuning = TuningsPublication["tunings"][number];

export type TuningPublicationDependencies = MergeDependencies & {
  readonly git: BranchGit;
  /** What the cycle recorded of itself on this machine. */
  readonly tuningEvidence: (cycle: string) => Promise<TuningEvidence>;
  /** The names of the machine and its user, which no guidance may hold. */
  readonly names: readonly string[];
  readonly log: (line: string) => void;
};

/** The tuning files as the loop's branch had them after a tuning, or a job kind's as it has them now. */
type State = {
  /** The tuning's cycle, or `state-<job kind>-…` for the branch as it is. */
  readonly name: string;
  readonly isCycle: boolean;
  readonly files: ReadCommitted;
  /** The job kinds whose configurations it brings: those it changed. */
  readonly jobKinds: readonly EvaluatedJobKind[];
  /** What it did to them. */
  readonly own: readonly string[];
};

function filesOf(git: BranchGit, tree: string): ReadCommitted {
  return (path) => (git(["ls-tree", tree, "--", `:(literal)${path}`]).trim().length === 0 ? null : git(["cat-file", "blob", `${tree}:${path}`]));
}

const activeFiles = (files: ReadCommitted): ActiveFile[] => evaluatedJobKinds.map((jobKind) => committedActive(files, jobKind)).filter((file) => file !== null);
const testRuns = (files: ReadCommitted): string[] => committedLedger(files).exposures.map((item) => item.testRun);

/** The branch after each tuning `base` lacks and the branch still knows, oldest first, and then each job kind as it is. */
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
    const changed = evaluatedJobKinds.map((jobKind) => {
      const known = eventsOf(committedActive(before, jobKind));
      return { jobKind, events: [...eventsOf(committedActive(files, jobKind))].filter((event) => !known.has(event)) };
    }).filter(({ events }) => events.length > 0);
    states.set(name, { name, isCycle: true, files, jobKinds: changed.map(({ jobKind }) => jobKind), own: changed.flatMap(({ events }) => events) });
  }
  // What changed outside the tunings: each job kind's by itself, so that one refused keeps no other back.
  const present = activeFiles(now).map(({ jobKind }): State => {
    const hash = createHash("sha256").update(JSON.stringify([committedTuningPaths.active(jobKind), committedTuningPaths.certificate(jobKind)].map(now))).digest("hex").slice(0, 12);
    return { name: `state-${jobKind}-${hash}`, isCycle: false, files: now, jobKinds: [jobKind], own: [] };
  });
  return [...states.values(), ...present];
}

/** Why the words of a document of tuning must not be published, or null. */
function refusal(part: object, names: readonly string[]): string | null {
  const found = textsOf(part).map((text) => unpublishable(text, [])).find((reason) => reason !== null);
  if (found !== undefined) return found;
  const active = "active" in part ? (part as ActiveFile) : null;
  // Only what was written in words can name somebody; an ID or a model can hold any word.
  const guidance = active === null ? ("tuning" in part ? [part as { tuning: { guidance: readonly string[] } }] : []) : [active.active, ...active.history, ...active.rolledBack];
  const words = [...guidance.flatMap((item) => item.tuning?.guidance ?? []), ...(active?.rolledBack.map((entry) => entry.reason ?? "") ?? [])];
  return words.map((text) => unpublishable(text, names)).find((reason) => reason !== null) ?? null;
}

/** What the default branch lacks of a state; what changed only in the ledger is left to the next tuning when the state is no tuning's. */
function missing({ git, names }: TuningPublicationDependencies, state: State, base: string, refused: ReadonlyMap<string, string>, undone: ReadonlySet<string>): TuningFiles & PublishedPart {
  const refuse = (part: object) => {
    if ("active" in part && undone.has(useOf((part as ActiveFile).active) ?? "")) return "it was rolled back since";
    return refusal(part, names);
  };
  const part = missingTuning(filesOf(git, base), state.files, state.jobKinds, { refuse, refused });
  return { ...part, own: state.own, files: state.isCycle || part.events.length > 0 ? part.files : new Map() };
}

/** What a person refused, by why: what a pull request brought that was closed, or that the default branch lacks after its merge. */
function refusedEvents(git: BranchGit, base: string, baseBranch: string, pullRequests: readonly PullRequest[]): Map<string, string> {
  const files = filesOf(git, base);
  const known = new Set(evaluatedJobKinds.flatMap((jobKind) => [...eventsOf(committedActive(files, jobKind))]));
  const refused = new Map<string, string>();
  for (const { state, url, body, base: target } of pullRequests) {
    if (markedTuning(body) === null || target !== baseBranch || state === "OPEN") continue;
    for (const event of broughtEvents(body)) if (!known.has(event)) refused.set(event, `${url}, which brings ${event}, was ${state === "CLOSED" ? "closed" : "merged and undone"}`);
  }
  return refused;
}

async function describe(dependencies: TuningPublicationDependencies, state: State, part: PublishedPart): Promise<{ readonly title: string; readonly body: string }> {
  if (!state.isCycle) return describeState(state.name, committedActive(state.files, state.jobKinds[0]!)!, part);
  const evidence = await dependencies.tuningEvidence(state.name);
  return { title: tuningTitle(evidence, part), body: describeTuning(state.name, evidence, part, dependencies.names) };
}

/** Publishes one state, or returns null when the default branch lacks nothing of it that may be published. */
async function publishState(dependencies: TuningPublicationDependencies, state: State, refused: ReadonlyMap<string, string>, undone: ReadonlySet<string>, existing: PullRequest | null, baseBranch: string): Promise<{ readonly published: PublishedTuning; readonly waiting: boolean; readonly isRefused: boolean } | null> {
  const { git, host, log } = dependencies;
  let pullRequest = existing;
  let withheld: readonly string[] = [];
  const result = (status: PublishedTuning["status"], reason: string | null, waiting = false) => ({ published: { cycle: state.name, withheld: [...withheld], status, pullRequest: pullRequest?.url ?? null, reason }, waiting, isRefused: status === "not_merged" });
  try {
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const part = missing(dependencies, state, base, refused, undone);
    withheld = part.withheld;
    if (part.files.size === 0) return withheld.length === 0 || existing?.state === "MERGED" ? null : { ...result("not_merged", "nothing of it may be published"), isRefused: false };
    if (existing !== null && existing.base !== baseBranch) throw new NotMerged(`its pull request is for the branch ${existing.base}`);
    if (existing?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
    if (existing?.state === "MERGED") throw new NotMerged(`its pull request was merged before, and ${baseBranch} lacks it`);
    const text = await describe(dependencies, state, part);
    await dependencies.sleep(0);
    const branch = `loop-tuning/${state.name}`;
    const { commit, updated } = pushedBranch(dependencies, {
      branch, what: "the tuning", reference: `refs/loop-tuning/${state.name}`,
      commit: (parents) => git(["commit-tree", treeWith(git, base, part.files), ...parents.flatMap((parent) => ["-p", parent]), "-F", "-"], { input: `${text.title}\n\nLoop-Tuning: ${state.name}\n${evolutionTrailer}\n` }).trim(),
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
 * its own, merged once CI's `gate` passed on it before the next one is opened, and then what changed outside them, such as
 * a rollback. Only the ledger, the configurations in use and their certificates are read from the loop's branch. The ledger's
 * entries are published also when the configuration is not, and a tuning that is not merged keeps back only the
 * configurations that rest on its own. What fails is part of the result; only an interruption is an error.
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
    if (states.length === 0) return { failure: null, tunings };
    const undone = new Set(activeFiles(filesOf(git, `refs/heads/${branch}`)).flatMap((file) => file.rolledBack.map(useOf)).filter((use) => use !== null));
    const pullRequests = host.list();
    const refused = refusedEvents(git, base, baseBranch, pullRequests);
    const known = new Map<string, PullRequest>();
    // The newest first: a tuning keeps the one that was merged, else its newest.
    for (const item of pullRequests) {
      const name = markedTuning(item.body);
      if (name !== null && (!known.has(name) || item.state === "MERGED")) known.set(name, item);
    }
    const reported = new Set<string>();
    for (const state of states) {
      if (dependencies.stopRequested()) {
        log("Not every tuning is published yet: the loop was asked to stop.");
        break;
      }
      const outcome = await publishState(dependencies, state, refused, undone, known.get(state.name) ?? null, baseBranch);
      if (outcome === null) continue;
      const { published } = outcome;
      // A job kind as it is repeats what its last tuning could not bring.
      const isKnown = !state.isCycle && !outcome.isRefused && published.status === "not_merged" && published.withheld.every((item) => reported.has(item));
      if (isKnown) continue;
      for (const item of published.withheld) reported.add(item);
      tunings.push(published);
      for (const item of published.withheld) log(`Tuning ${state.name}: not published: ${item}.`);
      log(`Tuning ${state.name}: ${published.status === "merged" ? "merged" : "NOT merged"}${published.pullRequest === null ? "" : `, ${published.pullRequest}`}${published.reason === null ? "" : `; ${published.reason}`}.`);
      if (outcome.waiting) return { failure: null, tunings, waiting: true };
      // What is not merged as one tuning is not brought in with another.
      if (!outcome.isRefused) continue;
      const reason = `the pull request of ${state.name} was not merged`;
      for (const event of state.own) if (!refused.has(event)) refused.set(event, reason);
      for (const jobKind of state.jobKinds) reported.add(withheldConfiguration(jobKind, [reason]));
    }
    return { failure: null, tunings };
  } catch (error) {
    if (!isExpected(error)) throw error;
    log(`The tunings were NOT published: ${error.message}`);
    return { failure: error.message, tunings };
  }
}

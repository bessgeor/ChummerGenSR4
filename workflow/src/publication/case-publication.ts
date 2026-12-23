import { join } from "node:path";
import type { BranchGit } from "../git/branch-git.js";
import { createScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { readAttempts } from "../discovery/attempts.js";
import { readRegistry, type RegistryPaths } from "../discovery/registry.js";
import { describeCases, markedDiscovery } from "./case-evidence.js";
import { caseFilePaths, casesAt, caseFileTexts, newCases, withCases, type Cases, type NewCases } from "./case-files.js";
import { isAncestor, isExpected, mergeOncePassed, NotMerged, StillWaiting, type MergeDependencies } from "./merge-once-passed.js";
import type { CasesPublication } from "./publication-document.js";
import type { PullRequest } from "./pull-request-host.js";

type PublishedCases = CasesPublication["discoveries"][number];

export type CasePublicationDependencies = MergeDependencies & {
  readonly git: BranchGit;
  /** The registry, its case file and the attempts as the loop's discoveries wrote them into the working tree. */
  readonly registry: RegistryPaths;
  /** The model of a job's record, null when it is not known. */
  readonly modelOf: (recordId: string) => Promise<string | null>;
  /** The names of the machine and its user, which no case may type. */
  readonly names: readonly string[];
  readonly log: (line: string) => void;
};

/** How often, and how many times, GitHub is asked for a pull request's new head after a push. */
const headPollMilliseconds = 3_000;
const headPolls = 20;

/** The tree of `commit` with the cases' three files. */
function treeWith(git: BranchGit, commit: string, cases: Cases): string {
  const folder = createScratchFolder("loop-cases-");
  try {
    const env = { GIT_INDEX_FILE: join(folder.path, "index") };
    git(["read-tree", commit], { env });
    for (const [path, text] of caseFileTexts(cases)) {
      const blob = git(["hash-object", "-w", "--stdin"], { input: text }).trim();
      git(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`], { env });
    }
    return git(["write-tree"], { env }).trim();
  } finally {
    folder.remove();
  }
}

const count = (cases: number) => `${cases} ${cases === 1 ? "case" : "cases"}`;

/** Commits a discovery's cases on `parents`, the last of which is the default branch, and keeps the commit under the discovery's own reference. */
function commitCases(dependencies: CasePublicationDependencies, local: Cases, discovery: string, parents: readonly string[]): string {
  const { git, names } = dependencies;
  const onto = parents.at(-1)!;
  const base = casesAt(git, onto, local.registry);
  const added = newCases(git, onto, base, local, names).find((item) => item.discovery === discovery) ?? { discovery, entries: [], withheld: [] };
  const commit = git(["commit-tree", treeWith(git, onto, withCases(base, local, added)), ...parents.flatMap((parent) => ["-p", parent]), "-F", "-"], {
    input: `Add ${count(added.entries.length)} the loop discovered\n\nLoop-Cases: ${discovery}\n`,
  }).trim();
  git(["update-ref", ownReference(discovery), commit]);
  return commit;
}

/** The last commit the loop made of a discovery's cases: what its branch may hold. The registry here can have changed since. */
const ownReference = (discovery: string) => `refs/loop-cases/${discovery}`;

function isOwn(git: BranchGit, discovery: string, pushed: string): boolean {
  const reference = ownReference(discovery);
  return git(["for-each-ref", "--format=%(objectname)", reference]).trim().length > 0 && isAncestor(git, pushed, reference);
}

/**
 * The commit of the discovery's branch, pushed when there is none, or on top of it when the default branch's case files
 * changed since, or anything there after CI refused it. A branch that holds what the loop did not commit is refused.
 */
function pushedBranch(dependencies: CasePublicationDependencies, local: Cases, discovery: string, branch: string, base: string): { readonly commit: string; readonly updated: boolean } {
  const { git, host } = dependencies;
  const pushed = host.fetch(branch);
  if (pushed !== null) {
    if (!isOwn(git, discovery, pushed)) throw new NotMerged(`the branch ${branch} holds something else than the discovery's cases`);
    const start = git(["merge-base", base, pushed]).trim();
    const changed = git(["diff-tree", "-r", "--name-only", start, base, "--", ...Object.values(caseFilePaths)]).trim().length > 0;
    if (!changed && (start === base || host.gate(pushed) !== "failed")) return { commit: pushed, updated: false };
  }
  const commit = commitCases(dependencies, local, discovery, pushed === null ? [base] : [pushed, base]);
  host.push(commit, branch);
  return { commit, updated: true };
}

/** Waits until GitHub shows the pushed commit as the pull request's head. */
async function withHead(dependencies: CasePublicationDependencies, pullRequest: PullRequest, commit: string): Promise<PullRequest> {
  let current = pullRequest;
  for (let polls = 0; current.headCommit !== commit; polls++) {
    if (polls >= headPolls) throw new StillWaiting("GitHub does not show its new commit yet");
    await dependencies.sleep(headPollMilliseconds);
    current = dependencies.host.view(pullRequest.number);
  }
  return current;
}

async function publishDiscovery(dependencies: CasePublicationDependencies, local: Cases, found: NewCases, existing: PullRequest | null, baseBranch: string): Promise<{ readonly published: PublishedCases; readonly settled: boolean }> {
  const { git, host, log } = dependencies;
  const { discovery } = found;
  let pullRequest = existing;
  const result = (status: PublishedCases["status"], reason: string | null, settled: boolean) => ({
    published: { discovery, cases: found.entries.map((entry) => entry.case), withheld: [...found.withheld], status, pullRequest: pullRequest?.url ?? null, reason }, settled,
  });
  try {
    if (existing !== null && existing.base !== baseBranch) throw new NotMerged(`its pull request is for the branch ${existing.base}`);
    if (existing?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
    if (found.entries.length === 0) throw new NotMerged("none of these cases may be published");
    if (existing?.state === "MERGED") throw new NotMerged("its pull request was merged before, and the default branch lacks these cases");
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    // Read before anything is pushed.
    const replaced = casesAt(git, base, local.registry).registry.entries.filter((entry) => found.entries.some((item) => item.case === entry.case || item.actionsSha256 === entry.actionsSha256));
    const text = { title: `Loop cases: ${count(found.entries.length)} from ${discovery}`, body: await describeCases(found, replaced.map((entry) => entry.case), dependencies.modelOf) };
    await dependencies.sleep(0);
    const branch = `loop-cases/${discovery}`;
    const { commit, updated } = pushedBranch(dependencies, local, discovery, branch, base);
    if (pullRequest === null) pullRequest = host.open({ branch, base: baseBranch, ...text });
    else if (updated) host.describe(pullRequest.number, text);
    log(`Cases of ${discovery}: ${pullRequest.url} is open; waiting for CI.`);
    await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, commit));
    return result("merged", null, true);
  } catch (error) {
    if (!(error instanceof NotMerged || isExpected(error))) throw error;
    // While a pull request is open and may still be merged, or nobody knows, no other is opened.
    return result("not_merged", error.message, pullRequest === null || (error instanceof NotMerged && !(error instanceof StillWaiting)));
  }
}

/**
 * Publishes the cases the loop's discoveries admitted and the remote's default branch lacks, the oldest discovery first: each
 * discovery's as a pull request of its own, merged once CI's `gate` passed on it, before the next one is opened. The working
 * tree and the loop's branch stay as they are. What fails is part of the result; only an interruption is an error.
 */
export async function publishCases(dependencies: CasePublicationDependencies): Promise<CasesPublication> {
  const { git, host, log } = dependencies;
  const discoveries: PublishedCases[] = [];
  try {
    const registry = readRegistry(dependencies.registry);
    if (registry === null) return { failure: null, discoveries };
    const local: Cases = { registry, attempts: readAttempts(dependencies.registry.attempts) };
    const baseBranch = host.defaultBranch();
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const pending = newCases(git, base, casesAt(git, base, registry), local, dependencies.names);
    if (pending.length === 0) return { failure: null, discoveries };
    const unnamed = pending.find((item) => !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(item.discovery));
    if (unnamed !== undefined) throw new SetupError(`The registry names the discovery ${unnamed.discovery}, which is no thread ID.`);
    const known = new Map<string, PullRequest>();
    // The newest first: a discovery keeps the one that was merged, else its newest.
    for (const item of host.list()) {
      const discovery = markedDiscovery(item.body);
      if (discovery !== null && (!known.has(discovery) || item.state === "MERGED")) known.set(discovery, item);
    }
    for (const [index, found] of pending.entries()) {
      if (dependencies.stopRequested()) {
        log(`The cases of ${pending.length - index} discoveries are not published yet: the loop was asked to stop.`);
        break;
      }
      const { published, settled } = await publishDiscovery(dependencies, local, found, known.get(found.discovery) ?? null, baseBranch);
      discoveries.push(published);
      for (const item of published.withheld) log(`Case ${item.case}: not published; ${item.reason}.`);
      log(`Cases of ${found.discovery}: ${published.status === "merged" ? "merged" : "NOT merged"}, ${count(published.cases.length)}${published.pullRequest === null ? "" : `, ${published.pullRequest}`}${published.reason === null ? "" : `; ${published.reason}`}.`);
      if (!settled) break;
    }
    return { failure: null, discoveries };
  } catch (error) {
    if (!isExpected(error)) throw error;
    log(`The discovered cases were NOT published: ${error.message}`);
    return { failure: error.message, discoveries };
  }
}

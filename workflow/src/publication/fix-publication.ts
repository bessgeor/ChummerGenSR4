import { z } from "zod";
import { compiledFolders, isCompiledPath } from "../compiled-source.js";
import type { BranchGit, GitCommandError } from "../git/branch-git.js";
import { headBranch } from "../git/integration.js";
import { SetupError } from "../host/setup-error.js";
import { inAreas } from "../goal/goal-file.js";
import { describeFix, markedFix, type FixEvidence } from "./fix-evidence.js";
import { valueWithoutPaths, withoutPaths } from "./without-paths.js";
import { refused, type GateState, type PullRequest, type PullRequestHost } from "./pull-request-host.js";

/** What became of the fixes the default branch lacked: `failure` says why none could be looked at. */
export const PublicationSchema = z.strictObject({
  failure: z.string().nullable(),
  fixes: z.array(z.strictObject({
    /** `<thread>/<cluster>`. */
    fix: z.string().min(1),
    status: z.enum(["merged", "not_merged"]),
    pullRequest: z.string().nullable(),
    /** Why it was not merged, or why no merge was needed. */
    reason: z.string().nullable(),
  })),
});
export type Publication = z.infer<typeof PublicationSchema>;
type PublishedFix = Publication["fixes"][number];

export type PublicationDependencies = {
  readonly git: BranchGit;
  readonly host: PullRequestHost;
  readonly evidence: (threadId: string, clusterId: string) => Promise<FixEvidence>;
  /** Waits; rejects when the loop is interrupted. */
  readonly sleep: (milliseconds: number) => Promise<void>;
  /** Whether somebody asked the loop to stop: it then waits no longer for CI. */
  readonly stopRequested: () => boolean;
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

/** How often CI is asked, and how long the loop waits for it. */
export const gatePollMilliseconds = 30_000;
export const gateTimeoutMilliseconds = 60 * 60_000;
/** How many times in a row GitHub may fail to answer while the loop waits. */
const toleratedFailures = 5;

/** A fix the loop merged into its branch: the merge commit, whose first parent is the branch before it. */
type PendingFix = { readonly fix: string; readonly threadId: string; readonly clusterId: string; readonly merge: string };

/** Whether it is a step toward a goal, which may change more than what is compiled into the app: the goal's areas. */
const isGoalStep = (fix: PendingFix) => /^goal-\d+$/.test(fix.clusterId);

/**
 * What the branch has that `base` lacks: its fixes to publish, oldest first, those it is not to publish with the
 * reason, and the commits that merged, made or undid a fix, or undid that again.
 */
type BranchFixes = { readonly pending: readonly PendingFix[]; readonly skipped: readonly { readonly fix: string; readonly reason: string }[]; readonly ownCommits: ReadonlySet<string> };

const lines = (text: string): string[] => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);

/** The commits of `base..branch` that say "This reverts commit", oldest first, with the commits they name. */
function reverts(git: BranchGit, base: string, branch: string): { readonly commit: string; readonly reverted: readonly string[] }[] {
  return git(["log", "--topo-order", "--reverse", "--format=%H%x1f%B%x1e", `${base}..refs/heads/${branch}`]).split("\x1e").flatMap((entry) => {
    const [commit, message] = entry.trim().split("\x1f");
    const reverted = [...(message ?? "").matchAll(/This reverts commit ([0-9a-f]{40})/g)].map((match) => match[1]!);
    return reverted.length === 0 ? [] : [{ commit: commit!, reverted }];
  });
}

/** The fixes merged into `branch`, directly or with another branch, that `base` lacks. One undone there is not published, nor a copy: it was not verified where it is now. */
export function branchFixes(git: BranchGit, base: string, branch: string): BranchFixes {
  const undoing = reverts(git, base, branch);
  // A commit names only older ones, so this ends.
  const isReverted = (commit: string): boolean => undoing.some((item) => item.reverted.includes(commit) && !isReverted(item.commit));
  const pending = new Map<string, PendingFix>();
  const skipped: { fix: string; reason: string }[] = [];
  const ownCommits = new Set<string>();
  const text = git(["log", "--topo-order", "--reverse", "--format=%H%x1f%P%x1f%(trailers:key=Merged-Fix,valueonly,separator=%x1d)", `${base}..refs/heads/${branch}`]);
  for (const line of text.split(/\r?\n/)) {
    const [merge, parents, value] = line.split("\x1f");
    const fix = value?.trim() ?? "";
    if (merge === undefined || parents === undefined || fix.length === 0) continue;
    const parts = /^([A-Za-z0-9][A-Za-z0-9_-]*)\/([A-Za-z0-9][A-Za-z0-9_-]*)$/.exec(fix);
    if (parts === null) throw new SetupError(`The commit ${merge} has the trailer Merged-Fix: ${fix}, which names no fix.`);
    const source = parents.split(" ")[1];
    if (source === undefined) {
      skipped.push({ fix, reason: `${merge} is a copy of its merge, which nobody verified` });
      continue;
    }
    const made = lines(git(["rev-list", `${merge}^1..${source}`]));
    for (const commit of [merge, ...made]) ownCommits.add(commit);
    if (pending.has(fix) || skipped.some((item) => item.fix === fix)) continue;
    if ([merge, ...made].some(isReverted) || isUndone(git, merge, branch)) skipped.push({ fix, reason: `${branch} no longer has it` });
    // A fix whose change the branch had already is that other change, which is not the loop's to publish.
    else if (changedPaths(git, merge).length > 0) pending.set(fix, { fix, threadId: parts[1]!, clusterId: parts[2]!, merge });
  }
  for (const { commit, reverted } of undoing) if (reverted.every((item) => ownCommits.has(item))) ownCommits.add(commit);
  return { pending: [...pending.values()], skipped, ownCommits };
}

/** The paths a fix changed. */
function changedPaths(git: BranchGit, merge: string): string[] {
  return git(["diff-tree", "-r", "-z", "--no-renames", "--name-only", `${merge}^1`, merge]).split("\0").filter((path) => path.length > 0);
}

/** Whether every file a fix changed is on the branch as it was before the fix. */
function isUndone(git: BranchGit, merge: string, branch: string): boolean {
  const files = changedPaths(git, merge);
  return files.length > 0 && git(["diff-tree", "-r", "--no-renames", "--name-only", `${merge}^1`, `refs/heads/${branch}`, "--", ...files.map((path) => `:(literal)${path}`)]).trim().length === 0;
}

/** The tree of the branch before the fix merged into `base`; a file whose changes conflict holds both. */
function mergedTree(git: BranchGit, fix: PendingFix, base: string): string {
  try {
    return lines(git(["merge-tree", "--write-tree", "--no-messages", base, `${fix.merge}^1`]))[0]!;
  } catch (error) {
    if (refused(error)) return lines((error as GitCommandError).stdout)[0]!;
    throw error;
  }
}

/** The files of the app that differ between two trees. */
function differing(git: BranchGit, left: string, right: string): Set<string> {
  return new Set(git(["diff-tree", "-r", "-z", "--no-renames", "--name-only", left, right, "--", ...compiledFolders]).split("\0").filter((path) => path.length > 0));
}

/**
 * The files of the app that somebody else than the loop changed on the branch before the fix, and that would not be on
 * `base` as the fix was verified with them. Such a file is fine when `base` has it as it was before the fix, or when
 * merging the branch before the fix would not change it. A merge counts with every file that differs
 * from one of its parents, since a person can have resolved it in any way.
 */
function missingChanges(git: BranchGit, fix: PendingFix, ownCommits: ReadonlySet<string>, base: string): string[] {
  const others = lines(git(["rev-list", `${base}..${fix.merge}^1`])).filter((commit) => !ownCommits.has(commit));
  const touched = new Set(others.flatMap((commit) =>
    git(["diff-tree", "-r", "-m", "-z", "--root", "--no-renames", "--no-commit-id", "--name-only", commit, "--", ...compiledFolders]).split("\0").filter((path) => path.length > 0)));
  if (touched.size === 0) return [];
  const before = differing(git, base, `${fix.merge}^1`);
  const added = differing(git, base, mergedTree(git, fix, base));
  return [...touched].filter((path) => before.has(path) && added.has(path));
}

/** The files of the fix's own records that hold a path of the machine. */
function recordsWithPaths(git: BranchGit, merge: string, files: readonly string[]): string[] {
  return files.filter((path) => {
    if (!path.startsWith("fixes/") || git(["ls-tree", merge, "--", `:(literal)${path}`]).trim().length === 0) return false;
    const text = git(["cat-file", "blob", `${merge}:${path}`]);
    if (!path.endsWith(".json")) return withoutPaths(text) !== text;
    // JSON doubles every backslash, which would look like a share.
    const value: unknown = JSON.parse(text);
    return JSON.stringify(valueWithoutPaths(value)) !== JSON.stringify(value);
  });
}

/** The tree of `base` with a fix applied, or null when they conflict. */
function appliedTree(git: BranchGit, fix: PendingFix, base: string): string | null {
  try {
    return git(["merge-tree", "--write-tree", "--no-messages", `--merge-base=${fix.merge}^1`, base, fix.merge]).split(/\r?\n/)[0]!.trim();
  } catch (error) {
    if (refused(error)) return null;
    throw error;
  }
}

function isAncestor(git: BranchGit, commit: string, of: string): boolean {
  try {
    git(["merge-base", "--is-ancestor", commit, of]);
    return true;
  } catch (error) {
    if (refused(error)) return false;
    throw error;
  }
}

/** Whether `commit` is the fix and nothing else, on a commit of the default branch. */
function holdsOnlyFix(git: BranchGit, fix: PendingFix, commit: string, base: string): boolean {
  const parents = git(["log", "-1", "--format=%P", commit]).trim().split(" ").filter((parent) => parent.length > 0);
  if (parents.length !== 1 || !isAncestor(git, parents[0]!, base)) return false;
  return appliedTree(git, fix, parents[0]!) === git(["rev-parse", `${commit}^{tree}`]).trim();
}

/** The fix as one commit on `base`, with the fix commit's author and dates: the same commit whenever it is made. Its message holds no text of a model. */
function commitFix(git: BranchGit, fix: PendingFix, tree: string, base: string, title: string): string {
  const [name, email, date] = git(["log", "-1", "--format=%an%x00%ae%x00%aI", `${fix.merge}^2`]).trim().split("\0");
  return git(["commit-tree", tree, "-p", base, "-F", "-"], {
    input: `${title}\n\nLoop-Fix: ${fix.fix}\n`,
    env: { GIT_AUTHOR_NAME: name!, GIT_AUTHOR_EMAIL: email!, GIT_AUTHOR_DATE: date!, GIT_COMMITTER_NAME: name!, GIT_COMMITTER_EMAIL: email!, GIT_COMMITTER_DATE: date! },
  }).trim();
}

/** Whether git, GitHub or what they answered failed, which is recorded, rather than the program or an interruption. */
function isExpected(error: unknown): error is Error {
  return error instanceof SetupError || error instanceof z.ZodError || error instanceof SyntaxError;
}

/** Why a pull request is not merged. */
class NotMerged extends Error {}

/** Waits until CI's `gate` passed on the pull request's head, which stays the commit that was checked. */
async function waitForGate(dependencies: PublicationDependencies, pullRequest: PullRequest): Promise<void> {
  const { host, sleep, now } = dependencies;
  const deadline = now().getTime() + gateTimeoutMilliseconds;
  let failures = 0;
  let failedBefore = false;
  for (;;) {
    let current: PullRequest;
    let gate: GateState;
    try {
      current = host.view(pullRequest.number);
      gate = host.gate(pullRequest.headCommit);
      failures = 0;
    } catch (error) {
      if (!isExpected(error) || ++failures > toleratedFailures) throw error;
      await sleep(gatePollMilliseconds);
      continue;
    }
    if (current.state === "MERGED") return;
    if (current.state === "CLOSED") throw new NotMerged("it was closed while the loop waited for CI");
    if (current.headCommit !== pullRequest.headCommit) throw new NotMerged("its branch changed while the loop waited for CI");
    if (current.base !== pullRequest.base) throw new NotMerged("it was pointed at another branch while the loop waited for CI");
    if (current.mergeable === "CONFLICTING") throw new NotMerged("it conflicts with the default branch");
    // A cancelled run's gate can be there before the first check of the run that replaces it.
    if (gate === "failed" && failedBefore) throw new NotMerged("CI's gate failed");
    failedBefore = gate === "failed";
    if (gate === "passed" && current.mergeable === "MERGEABLE") return;
    if (now().getTime() >= deadline) throw new NotMerged(`CI's gate did not pass within ${gateTimeoutMilliseconds / 60_000} minutes`);
    if (dependencies.stopRequested()) throw new NotMerged("the loop was asked to stop while it waited for CI");
    await sleep(gatePollMilliseconds);
  }
}

/** Opens the fix's pull request, on its branch when an earlier try pushed it already. */
async function openPullRequest(dependencies: PublicationDependencies, fix: PendingFix, tree: string, base: { readonly branch: string; readonly commit: string }, files: readonly string[], evidence: FixEvidence): Promise<PullRequest> {
  const { git, host } = dependencies;
  const body = describeFix(fix.fix, evidence);
  const branch = `loop-fix/${fix.fix}`;
  // The commit's message holds no text of a model.
  const subject = `Loop ${evidence.goal === undefined ? "fix" : "step"} ${fix.clusterId}: ${files.length > 2 ? `${files.length} files` : files.join(", ")}`;
  // Interrupted: nothing is pushed any more.
  await dependencies.sleep(0);
  const pushed = host.fetch(branch);
  if (pushed === null) host.push(commitFix(git, fix, tree, base.commit, subject), branch);
  else if (!holdsOnlyFix(git, fix, pushed, base.commit)) throw new NotMerged(`the branch ${branch} holds something else than the fix`);
  const title = evidence.goal === undefined ? subject : `Loop step: ${withoutPaths(evidence.goal.step)}`;
  return host.open({ branch, base: base.branch, title, body });
}

async function publishFix(dependencies: PublicationDependencies, fix: PendingFix, ownCommits: ReadonlySet<string>, existing: PullRequest | null, baseBranch: string): Promise<PublishedFix> {
  const { git, host, log } = dependencies;
  let pullRequest = existing;
  const result = (status: PublishedFix["status"], reason: string | null): PublishedFix => ({ fix: fix.fix, status, pullRequest: pullRequest?.url ?? null, reason });
  if (existing !== null && existing.base !== baseBranch) return result("not_merged", `its pull request is for the branch ${existing.base}`);
  if (existing?.state === "MERGED") return result("merged", "merged before");
  try {
    if (existing?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const tree = appliedTree(git, fix, base);
    if (tree === null) throw new NotMerged(`the fix conflicts with ${baseBranch}`);
    if (tree === git(["rev-parse", `${base}^{tree}`]).trim()) return result("merged", `${baseBranch} holds the change already`);
    const files = changedPaths(git, fix.merge);
    // Without its evidence a fix is not pushed.
    const evidence = pullRequest === null || isGoalStep(fix) ? await dependencies.evidence(fix.threadId, fix.clusterId) : null;
    const areas = isGoalStep(fix) ? evidence?.goal?.areas ?? [] : [];
    const outside = files.filter((path) => !isCompiledPath(path) && !path.startsWith("fixes/") && !inAreas(areas, path));
    if (outside.length > 0) throw new NotMerged(`the fix changes ${outside.join(", ")}, which the loop may not publish`);
    const withPaths = recordsWithPaths(git, fix.merge, files);
    if (withPaths.length > 0) throw new NotMerged(`${withPaths.join(", ")} would publish a path of this machine`);
    const missing = missingChanges(git, fix, ownCommits, base);
    if (missing.length > 0) throw new NotMerged(`it was verified with changes to ${missing.join(", ")} that ${baseBranch} lacks`);
    if (pullRequest === null) {
      pullRequest = await openPullRequest(dependencies, fix, tree, { branch: baseBranch, commit: base }, files, evidence!);
      log(`Fix ${fix.fix}: opened ${pullRequest.url}; waiting for CI.`);
    } else {
      log(`Fix ${fix.fix}: ${pullRequest.url} is open; waiting for CI.`);
    }
    if (host.fetch(pullRequest.branch) !== pullRequest.headCommit || !holdsOnlyFix(git, fix, pullRequest.headCommit, base)) throw new NotMerged("its branch holds something else than the fix");
    await waitForGate(dependencies, pullRequest);
    await dependencies.sleep(0);
    if (host.view(pullRequest.number).state !== "MERGED") host.merge(pullRequest.number, pullRequest.headCommit);
    if (host.view(pullRequest.number).state !== "MERGED") throw new NotMerged("GitHub did not merge it");
    return result("merged", null);
  } catch (error) {
    if (!(error instanceof NotMerged || isExpected(error))) throw error;
    return result("not_merged", error.message);
  }
}

/**
 * Publishes the fixes the branch `HEAD` names has and the remote's default branch lacks, oldest first: each as a pull
 * request of its own, merged once CI's `gate` passed on it. A fix is published only when every earlier one is merged,
 * since it was verified on top of them. What fails is part of the result; only an interruption is an error.
 */
export async function publishFixes(dependencies: PublicationDependencies): Promise<Publication> {
  const { git, host, log } = dependencies;
  const fixes: PublishedFix[] = [];
  try {
    const { branch } = headBranch(git);
    if (branch === null) throw new SetupError("HEAD is detached, so there is no branch whose fixes could be published.");
    const baseBranch = host.defaultBranch();
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const { pending, skipped, ownCommits } = branchFixes(git, base, branch);
    for (const { fix, reason } of skipped) log(`Fix ${fix}: not published; ${reason}.`);
    if (pending.length === 0) return { failure: null, fixes };
    const known = new Map<string, PullRequest>();
    // The newest first: a fix keeps the one that was merged, else its newest.
    for (const item of host.list()) {
      const fix = markedFix(item.body);
      if (fix !== null && (!known.has(fix) || item.state === "MERGED")) known.set(fix, item);
    }
    let waitsFor: string | null = null;
    for (const fix of pending) {
      const published: PublishedFix = waitsFor === null
        ? await publishFix(dependencies, fix, ownCommits, known.get(fix.fix) ?? null, baseBranch)
        : { fix: fix.fix, status: "not_merged", pullRequest: known.get(fix.fix)?.url ?? null, reason: `it was verified on top of ${waitsFor}, which is not merged` };
      fixes.push(published);
      log(`Fix ${fix.fix}: ${published.status === "merged" ? "merged" : "NOT merged"}${published.pullRequest === null ? "" : `, ${published.pullRequest}`}${published.reason === null ? "" : `; ${published.reason}`}.`);
      if (published.status !== "merged") waitsFor ??= fix.fix;
    }
    return { failure: null, fixes };
  } catch (error) {
    if (!isExpected(error)) throw error;
    log(`The fixes were NOT published: ${error.message}`);
    return { failure: error.message, fixes };
  }
}

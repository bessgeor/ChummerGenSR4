import { z } from "zod";
import type { BranchGit } from "../git/branch-git.js";
import { SetupError } from "../host/setup-error.js";
import { refused, type GateState, type PullRequest, type PullRequestHost } from "./pull-request-host.js";

/** What waiting for CI and merging needs. */
export type MergeDependencies = {
  readonly host: PullRequestHost;
  /** Waits; rejects when the loop is interrupted. */
  readonly sleep: (milliseconds: number) => Promise<void>;
  /** Whether somebody asked the loop to stop: it then waits no longer for CI. */
  readonly stopRequested: () => boolean;
  readonly now: () => Date;
  /** Waits until no other loop of this machine merges, and returns what lets the next one. */
  readonly mergeTurn?: () => Promise<() => void>;
};

/** How often CI is asked, and how long the loop waits for it. */
export const gatePollMilliseconds = 30_000;
export const gateTimeoutMilliseconds = 60 * 60_000;
/** How many times in a row GitHub may fail to answer while the loop waits. */
const toleratedFailures = 5;

export function isAncestor(git: BranchGit, commit: string, of: string): boolean {
  try {
    git(["merge-base", "--is-ancestor", commit, of]);
    return true;
  } catch (error) {
    if (refused(error)) return false;
    throw error;
  }
}

/** Whether git, GitHub or what they answered failed, which is recorded, rather than the program or an interruption. */
export function isExpected(error: unknown): error is Error {
  return error instanceof SetupError || error instanceof z.ZodError || error instanceof SyntaxError;
}

/** Why a pull request is not merged. */
export class NotMerged extends Error {}

/** Why it is not merged yet, although nothing speaks against it: its CI has not ended. */
export class StillWaiting extends NotMerged {}

/** CI passed, but on a default branch that changed since in what the pull request is judged by. */
export class Outdated extends NotMerged {}

/** Waits until CI's `gate` passed on the pull request's head, which stays the commit that was checked. */
async function waitForGate(dependencies: MergeDependencies, pullRequest: PullRequest): Promise<void> {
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
    if (now().getTime() >= deadline) throw new StillWaiting(`CI's gate did not pass within ${gateTimeoutMilliseconds / 60_000} minutes`);
    if (dependencies.stopRequested()) throw new StillWaiting("the loop was asked to stop while it waited for CI");
    await sleep(gatePollMilliseconds);
  }
}

/**
 * Merges a pull request whose head is known to hold what was verified, once CI's `gate` passed on it. `isOutdated` is asked
 * after that, while no other loop of the machine merges.
 */
export async function mergeOncePassed(dependencies: MergeDependencies, pullRequest: PullRequest, isOutdated: () => boolean = () => false): Promise<void> {
  const { host } = dependencies;
  await waitForGate(dependencies, pullRequest);
  const release = await dependencies.mergeTurn?.();
  try {
    await dependencies.sleep(0);
    if (host.view(pullRequest.number).state !== "MERGED") {
      if (isOutdated()) throw new Outdated("the default branch changed after CI had checked it");
      host.merge(pullRequest.number, pullRequest.headCommit);
    }
  } finally {
    release?.();
  }
  if (host.view(pullRequest.number).state !== "MERGED") throw new NotMerged("GitHub did not merge it");
}

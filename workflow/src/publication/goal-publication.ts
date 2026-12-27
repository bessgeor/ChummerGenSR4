import { evolutionTrailer } from "../git/change-origin.js";
import { waysPath } from "../coverage/declared-ways.js";
import { documentText } from "../discovery/registry.js";
import type { BranchGit } from "../git/branch-git.js";
import { GoalFileSchema } from "../goal/goal-file.js";
import type { MetGoal } from "../goal/goals-here.js";
import { GoalRecordSchema, goalRecordPath, goalSha256 } from "../goal/met-goal.js";
import { SetupError } from "../host/setup-error.js";
import { parsedFile } from "./case-files.js";
import {
  isExpected,
  mergeOncePassed,
  NotMerged,
  StillWaiting,
  type MergeDependencies,
} from "./merge-once-passed.js";
import { pushedBranch, treeWith, withHead } from "./own-branch.js";
import type { GoalsPublication, Publication } from "./publication-document.js";
import type { PullRequest } from "./pull-request-host.js";

type PublishedGoal = GoalsPublication["goals"][number];

export type GoalPublicationDependencies = MergeDependencies & {
  readonly git: BranchGit;
  /** The goals that were met as they are now, by name. */
  readonly metGoals: () => readonly MetGoal[];
  readonly log: (line: string) => void;
};

const marker = ({ goal, met }: MetGoal) => `<!-- parity-loop-goal: ${goal.name} ${met.thread} -->`;

function recordText({ goal, met }: MetGoal): string {
  return documentText({ schemaVersion: 1, goal: goal.name, ...met });
}

/** The files that say the goal was met and what keeps it. */
function recordFiles(item: MetGoal): (readonly [string, string])[] {
  const { goal, ways } = item;
  const record = [goalRecordPath(goal.name), recordText(item)] as const;
  return ways === null ? [record] : [record, [waysPath(goal.name), documentText(ways)]];
}

function describe(item: MetGoal): string {
  const { goal, met } = item;
  return [
    marker(item),
    "**The parity loop met this goal, opened this pull request and merges it once CI passes.**",
    "",
    `Goal: ${goal.title}`,
    "",
    ...goal.statements.map((statement) => `- ${statement.says}`),
    "",
    "The record names the version of the goal that was met. A change of the goal makes it void.",
    "",
    `Thread \`${met.thread}\`, ${met.metUtc}.`,
    "",
  ].join("\n");
}

/** Why the goal's record cannot be published yet, or null when it does. */
function held({ goal, ways }: MetGoal, earlier: Publication): string | null {
  if (goal.step === "discover" && ways === null) return "the ways that keep the goal are missing";
  if (earlier.failure !== null || earlier.fixes.some((fix) => fix.status !== "merged"))
    return "the default branch lacks a fix that the goal was met with";
  const lacks = "the default branch lacks a case that the goal was met with";
  const { cases } = earlier;
  if (cases === undefined || cases.failure !== null) return lacks;
  if (cases.discoveries.some((item) => item.cases.length > 0 && item.status !== "merged"))
    return lacks;
  // A case that may not be published is still part of what a goal of discoveries counted.
  const isKeptBack = cases.discoveries.some((item) => item.withheld.length > 0);
  return goal.step === "discover" && isKeptBack ? lacks : null;
}

async function publishGoal(
  dependencies: GoalPublicationDependencies,
  item: MetGoal,
  existing: PullRequest | null,
  baseBranch: string,
): Promise<{ readonly published: PublishedGoal; readonly settled: boolean }> {
  const { git, host, log } = dependencies;
  const { goal, met } = item;
  let pullRequest = existing;
  const result = (status: PublishedGoal["status"], reason: string | null, settled: boolean) => ({
    published: {
      goal: goal.name,
      thread: met.thread,
      status,
      pullRequest: pullRequest?.url ?? null,
      reason,
    },
    settled,
  });
  try {
    if (existing !== null && existing.base !== baseBranch)
      throw new NotMerged(`its pull request is for the branch ${existing.base}`);
    if (existing?.state === "CLOSED") throw new NotMerged("it was closed without a merge");
    if (existing?.state === "MERGED")
      throw new NotMerged("its pull request was merged before, and the record was removed since");
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    await dependencies.sleep(0);
    const name = `${goal.name}/${met.thread}`;
    const title = `Loop goal met: ${goal.name}`;
    const { commit } = pushedBranch(
      dependencies,
      {
        branch: `loop-goal/${name}`,
        what: "the record of the goal",
        reference: `refs/loop-goal/${name}`,
        commit: (parents) => {
          const tree = treeWith(git, parents.at(-1)!, recordFiles(item));
          const onto = parents.flatMap((parent) => ["-p", parent]);
          return git(["commit-tree", tree, ...onto, "-F", "-"], { input: `${title}\n\n${evolutionTrailer}\n` }).trim();
        },
        isOutdated: () => false,
      },
      base,
    );
    pullRequest ??= host.open({
      branch: `loop-goal/${name}`,
      base: baseBranch,
      title,
      body: describe(item),
    });
    log(`Goal ${goal.name}: ${pullRequest.url} is open; waiting for CI.`);
    await mergeOncePassed(dependencies, await withHead(dependencies, pullRequest, commit));
    return result("merged", null, true);
  } catch (error) {
    if (!(error instanceof NotMerged || isExpected(error))) throw error;
    // While a pull request may still be merged, or nobody knows, no other is opened.
    const isRefused = error instanceof NotMerged && !(error instanceof StillWaiting);
    return result("not_merged", error.message, pullRequest === null || isRefused);
  }
}

/** The met goals that the default branch has no record of, and why it cannot have one yet. */
function pendingGoals(
  git: BranchGit,
  base: string,
  metGoals: readonly MetGoal[],
  earlier: Publication,
): readonly { readonly item: MetGoal; readonly reason: string | null }[] {
  return metGoals.flatMap((item) => {
    const { goal } = item;
    const sha256 = goalSha256(goal);
    const record = parsedFile(git, base, goalRecordPath(goal.name), GoalRecordSchema);
    if (record?.goalSha256 === sha256) return [];
    const file = parsedFile(git, base, `workflow/goals/${goal.name}.json`, GoalFileSchema);
    if (file === null || goalSha256(file) !== sha256)
      return [{ item, reason: "the default branch has another version of the goal" }];
    return [{ item, reason: held(item, earlier) }];
  });
}

/**
 * Publishes the record of each met goal that the default branch lacks, as a pull request of its
 * own, merged once CI's `gate` passed: only when that branch holds the fixes and the cases that the goal
 * was met with. What fails is part of the result.
 */
export async function publishGoals(
  dependencies: GoalPublicationDependencies,
  earlier: Publication,
): Promise<GoalsPublication> {
  const { git, host, log } = dependencies;
  const goals: PublishedGoal[] = [];
  try {
    const metGoals = dependencies.metGoals();
    if (metGoals.length === 0) return { failure: null, goals };
    const baseBranch = host.defaultBranch();
    const base = host.fetch(baseBranch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${baseBranch}.`);
    const pending = pendingGoals(git, base, metGoals, earlier);
    if (pending.length === 0) return { failure: null, goals };
    const pullRequests = host.list();
    for (const { item, reason } of pending) {
      const { goal, met } = item;
      if (reason !== null) {
        log(`Goal ${goal.name}: its record is not published; ${reason}.`);
        const none = { status: "not_merged", pullRequest: null, reason } as const;
        goals.push({ goal: goal.name, thread: met.thread, ...none });
        continue;
      }
      if (dependencies.stopRequested()) break;
      // The newest first: the one that was merged counts, else the newest.
      const own = pullRequests.filter((pull) => pull.body.split("\n")[0]?.trim() === marker(item));
      const existing = own.find((pull) => pull.state === "MERGED") ?? own[0] ?? null;
      const { published, settled } = await publishGoal(dependencies, item, existing, baseBranch);
      goals.push(published);
      const ended = published.status === "merged" ? "merged" : `NOT merged; ${published.reason}`;
      log(`Goal ${goal.name}: its record is ${ended}.`);
      if (!settled) break;
    }
    return { failure: null, goals };
  } catch (error) {
    if (!isExpected(error)) throw error;
    log(`The met goals were NOT published: ${error.message}`);
    return { failure: error.message, goals };
  }
}

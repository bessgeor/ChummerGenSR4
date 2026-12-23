import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { AgentSettings } from "../agents/agent-settings.js";
import type { JobKind } from "../agents/agent-job.js";
import type { BranchGit } from "../git/branch-git.js";
import { runGoalJob, type GoalJobDependencies, type GoalJobRequest } from "../goal/goal-jobs.js";
import { GoalChangeSchema, validateChange } from "../goal/goal-schemas.js";
import { SetupError } from "../host/setup-error.js";
import { isExpected, NotMerged, StillWaiting, type MergeDependencies } from "../publication/merge-once-passed.js";
import { commitPatch } from "../repair/patch.js";
import { ReviewOutputSchema, validateReview, type ReviewOutput } from "../repair/review.js";
import { heldBack, readRepairs, recordRepair, signatureOf, type LoopFailure, type Repair } from "./failure.js";
import type { checkRepair, RunNode } from "./self-checks.js";
import { selfDevPrompt, SelfPlanSchema, selfPlanPrompt, selfPromptVersion, selfReviewPrompt, validateSelfPlan, type Feedback, type SelfPlan } from "./self-prompts.js";
import { commitSelfChange, isAnotherInFlight, mergeSelfChange, openSelfChange, type SelfChange } from "./self-publication.js";
import { guardRepair, isNewTest } from "./self-scope.js";

/** How often the developer may answer what a check or a reviewer found. */
export const maximumRounds = 4;

export type SelfRepairDependencies = GoalJobDependencies & MergeDependencies & {
  readonly git: BranchGit;
  readonly store: BaseStore;
  readonly settings: AgentSettings;
  readonly repositoryRoot: string;
  /** `out/self/`. */
  readonly selfFolder: string;
  readonly newRepairId: () => string;
  /** The names of the machine and its user. */
  readonly names: readonly string[];
  readonly node: RunNode;
  readonly check: typeof checkRepair;
  /** Merges a commit of the default branch into the checkout, once the source there is known to bring something. */
  readonly update: (commit: string, defaultBranch: string, backup: string) => void;
  readonly bringsProgram: (commit: string) => boolean;
  /** The folders of the failed run that the jobs may read, and the loop's record. */
  readonly runFiles: (loopId: string) => { readonly folders: readonly string[]; readonly loopJson: string | null };
  readonly signal?: AbortSignal;
};

/** The repair ended without a change that may be published. */
class Ended extends Error {
  constructor(readonly outcome: Repair["outcome"], message: string) {
    super(message);
  }
}

/** One repair: a plan, a change with its test, the program's rules, a review and the checks. */
class SelfRepair {
  private readonly folder: string;
  private readonly readable: readonly string[];
  private readonly context: Readonly<Record<string, string>>;

  constructor(private readonly dependencies: SelfRepairDependencies, private readonly repairId: string, private readonly base: string, failure: LoopFailure) {
    this.folder = join(dependencies.selfFolder, repairId);
    const { folders, loopJson } = dependencies.runFiles(failure.loopId);
    this.readable = folders;
    this.context = { "log.txt": `${failure.log.join("\n")}\n\nExit status: ${failure.exitStatus}\n`, ...(loopJson === null ? {} : { "loop.json": loopJson }) };
  }

  private async ask<T>(request: Pick<GoalJobRequest<T>, "kind" | "source" | "prompt" | "schema" | "validate" | "collect"> & { readonly context?: Readonly<Record<string, string>> }) {
    const { dependencies, repairId } = this;
    const result = await runGoalJob<T>(dependencies, dependencies.store, {
      ...request, threadId: repairId, options: { agents: dependencies.settings }, subject: "repair", work: { kind: "self-repair", promptVersion: selfPromptVersion },
      logFolder: join(this.folder, "logs"), context: { ...this.context, ...request.context }, readable: this.readable,
      ...(dependencies.signal === undefined ? {} : { signal: dependencies.signal }),
    });
    // A usage limit is no answer: nothing is recorded against the failure.
    if (result.status === "quota") throw new SetupError(`${request.kind} met a usage limit of ${result.provider}: ${result.reason}`);
    return result;
  }

  private async answer<T>(request: Parameters<SelfRepair["ask"]>[0] & { schema: GoalJobRequest<T>["schema"]; validate: GoalJobRequest<T>["validate"] }): Promise<T> {
    const result = await this.ask<T>(request as never);
    if (result.status === "failed") throw new Ended("gave_up", `${request.kind} failed: ${result.reason}`);
    return result.output;
  }

  async plan(earlier: readonly string[]): Promise<SelfPlan> {
    const plan = await this.answer<SelfPlan>({
      kind: "self-plan", source: { commit: this.base, branch: null }, schema: SelfPlanSchema, validate: validateSelfPlan as never,
      prompt: (paths) => selfPlanPrompt(paths, this.readable, earlier),
    });
    if (plan.outcome === "repair") return plan;
    throw new Ended(plan.outcome === "stuck" ? "gave_up" : plan.outcome, `${plan.cause} ${plan.reason}`);
  }

  /** The reviewed and checked change, as the developer's last commit. */
  async change(plan: SelfPlan): Promise<{ readonly tip: string; readonly change: Omit<SelfChange, "models"> }> {
    const { worktrees, names, log, node, repositoryRoot, check } = this.dependencies;
    const reviews: ReviewOutput[] = [];
    let tip = this.base;
    let feedback: Feedback | null = null;
    for (let round = 1; round <= maximumRounds; round++) {
      const from = tip;
      const written = await this.ask({
        kind: "self-dev", source: { commit: from, branch: `workflow/${this.repairId}/self` }, schema: GoalChangeSchema, validate: validateChange as never,
        prompt: (paths) => selfDevPrompt(paths, this.readable, plan, feedback),
        collect: (folder) => {
          // An editor on Windows may end lines its own way; the repository's sources end them with a line feed.
          for (const path of worktrees.stagedNames(folder, from).filter((name) => /\.tsx?$/.test(name))) {
            const text = textOf(join(folder, path));
            if (text?.includes("\r\n") === true) writeFileSync(join(folder, path), text.replaceAll("\r\n", "\n"));
          }
          tip = worktrees.commitAll(folder, `Repair ${this.repairId}, round ${round}\n`) ?? from;
        },
      });
      if (written.status === "failed") {
        feedback = { source: "job", text: `The job did not finish: ${written.reason}${feedback === null ? "" : `\nStill open: ${(feedback as Feedback).text}`}` };
        continue;
      }
      const { outcome, reason, summary } = GoalChangeSchema.parse(written.output);
      if (outcome === "stuck") throw new Ended("gave_up", `the developer could not make the repair: ${reason}`);
      const patch = commitPatch(worktrees, this.base, tip, join(this.folder, `round-${round}`));
      const broken = guardRepair(patch, names);
      if (broken.length > 0) {
        log(`Repair ${this.repairId}: round ${round} breaks ${broken.length} rules.`);
        feedback = { source: "the rules", text: broken.join("\n") };
        continue;
      }
      // Read before it runs: the checks execute the change on this machine.
      const review = await this.answer<ReviewOutput>({
        kind: "self-review", source: { commit: tip, branch: null }, context: { "change.diff": patch.text }, schema: ReviewOutputSchema, validate: validateReview as never,
        prompt: (paths) => selfReviewPrompt(paths, this.readable, plan, `${patch.text}\nThe author's reason: ${reason}`, reviews),
      });
      reviews.push(review);
      if (review.verdict === "revise") {
        feedback = { source: "review", text: review.findings.map((finding) => `- ${finding}`).join("\n") };
        continue;
      }
      const tests = patch.files.filter(isNewTest).map((file) => file.path);
      const problem = await check({ worktrees, repositoryRoot, folder: join(this.folder, `check-${round}`), base: this.base, tip, tests, node });
      if (problem === null) {
        return { tip, change: { repairId: this.repairId, plan, summary, reviews, files: patch.files.map((file) => file.path), tests } };
      }
      feedback = { source: "checks", text: problem };
    }
    throw new Ended("gave_up", `no change passed within ${maximumRounds} rounds; the last did not pass ${feedback?.source}: ${feedback?.text.slice(0, 1000)}`);
  }
}

const roles: readonly (readonly [string, JobKind])[] = [["Found the cause", "self-plan"], ["Wrote the change and its test", "self-dev"], ["Reviewed it", "self-review"]];

const inFlightPollMilliseconds = 30_000;
const inFlightPolls = 120;

/** What the loop does next: go on with the code the checkout now holds, or stay stopped. */
export type RepairResult = { readonly goOn: boolean; readonly reason: string };

/**
 * After a failure of the loop: takes a newer program from the default branch when there is one; else finds the cause,
 * repairs it within the loop's reach, publishes the repair as a pull request, merges it once CI passed and brings it into
 * the checkout. What fails is the result; the loop then stays stopped, as without it. Only an interruption is an error.
 */
export async function repairAfter(dependencies: SelfRepairDependencies, failure: LoopFailure): Promise<RepairResult> {
  const { host, selfFolder, now, log, signal } = dependencies;
  const signature = signatureOf(failure);
  let repair: Repair | null = null;
  const record = (change: Partial<Repair>) => {
    repair = { ...repair!, ...change };
    recordRepair(selfFolder, repair);
  };
  const end = (outcome: Repair["outcome"], reason: string | null) => record({ outcome, reason, endedUtc: now().toISOString() });
  const fetched = () => {
    const branch = host.defaultBranch();
    const commit = host.fetch(branch);
    if (commit === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
    return { branch, commit };
  };
  const update = (id: string) => {
    const { branch, commit } = fetched();
    dependencies.update(commit, branch, join(selfFolder, id, "set-aside"));
  };
  try {
    const waiting = readRepairs(selfFolder).filter((item) => item.outcome === "waiting").at(-1);
    if (waiting !== undefined && waiting.commit !== null) {
      const open = host.list().find((item) => item.url === waiting.pullRequest);
      if (open !== undefined && open.state !== "CLOSED") {
        repair = waiting;
        await mergeSelfChange(dependencies, open, waiting.commit);
        end("merged", null);
      } else recordRepair(selfFolder, { ...waiting, outcome: "not_merged", reason: "it was closed without a merge" });
      repair = null;
    }
    const { branch, commit: base } = fetched();
    if (dependencies.bringsProgram(base)) {
      update("newest");
      return { goOn: true, reason: `${branch} held a newer program, which the loop now runs` };
    }
    const earlier = readRepairs(selfFolder);
    const held = heldBack(earlier, signature, now());
    if (held !== null) return { goOn: false, reason: held };
    const repairId = dependencies.newRepairId();
    mkdirSync(join(selfFolder, repairId), { recursive: true });
    repair = { repairId, loopId: failure.loopId, signature, startedUtc: now().toISOString(), endedUtc: null, outcome: "running", reason: null, pullRequest: null, commit: null };
    log(`Repair ${repairId}: looking for the cause of the failure.`);
    const work = new SelfRepair(dependencies, repairId, base, failure);
    const plan = await work.plan(earlier.filter((item) => item.signature === signature).map((item) => item.pullRequest ?? item.repairId));
    log(`Repair ${repairId}: ${plan.title}`);
    const { tip, change } = await work.change(plan);
    for (let poll = 0; isAnotherInFlight(dependencies); poll++) {
      if (poll >= inFlightPolls || dependencies.stopRequested()) throw new Ended("not_merged", "another pull request of the loop waits for CI");
      await dependencies.sleep(inFlightPollMilliseconds);
    }
    const models = roles.map(([step, kind]) => ({ step, model: dependencies.settings.jobs[kind].model }));
    const commit = commitSelfChange(dependencies.git, { ...change, models }, base, tip);
    const opened = openSelfChange(dependencies, { ...change, models }, commit, branch);
    record({ pullRequest: opened.url, commit, outcome: "waiting" });
    log(`Repair ${repairId}: ${opened.url} is open; waiting for CI.`);
    await mergeSelfChange(dependencies, opened, commit);
    end("merged", null);
    update(repairId);
    return { goOn: true, reason: `${opened.url} repaired "${plan.title}"` };
  } catch (error) {
    if (signal?.aborted === true) throw error;
    const known = error instanceof Ended || error instanceof NotMerged || isExpected(error);
    const reason = known ? (error as Error).message : (error as Error).stack ?? String(error);
    const last = repair as Repair | null;
    // What a merged repair met afterwards, a usage limit and a failure of git or GitHub do not speak against another try.
    if (last !== null && last.outcome !== "merged") {
      if (error instanceof Ended) end(error.outcome, reason);
      else if (error instanceof StillWaiting) record({ outcome: "waiting", reason });
      else if (error instanceof NotMerged) end("not_merged", reason);
      else if (!known) end("gave_up", reason);
    }
    return { goOn: false, reason };
  }
}

/** The text of a file, or null when there is none. */
export function textOf(path: string): string | null {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

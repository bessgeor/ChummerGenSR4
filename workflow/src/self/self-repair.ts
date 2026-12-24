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
import { reachOf, selfDevPrompt, SelfPlanSchema, selfPlanPrompt, selfPromptVersion, selfReviewPrompt, validateSelfPlan, type Feedback, type SelfPlan } from "./self-prompts.js";
import { commitSelfChange, mergeSelfChange, openSelfChange, selfBranch, waitForOthers, type SelfChange } from "./self-publication.js";
import { guardRepair, isNewTest, outsideScope } from "./self-scope.js";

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
  readonly update: (commit: string, defaultBranch: string) => void;
  /** Why the checkout could not take the commit, or null. */
  readonly blocker: (commit: string, defaultBranch: string) => string | null;
  /** The files of the program that are not here as the commit has them. */
  readonly programDiffers: (commit: string) => readonly string[];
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
      kind: "self-plan", source: { commit: this.base, branch: null }, schema: SelfPlanSchema, validate: ((plan: SelfPlan) => validateSelfPlan(plan, this.dependencies.names)) as never,
      prompt: (paths) => selfPlanPrompt(paths, this.readable, earlier),
    });
    if (plan.outcome === "repair" || plan.outcome === "propose") return plan;
    throw new Ended(plan.outcome === "stuck" ? "gave_up" : plan.outcome, `${plan.cause} ${plan.reason}`);
  }

  /** `tip` with `paths` as they were in the base. */
  private withoutFiles(tip: string, paths: readonly string[]): string {
    if (paths.length === 0) return tip;
    const { git } = this.dependencies;
    const scratch = this.dependencies.createScratchFolder("workflow-self-index-");
    try {
      const env = { GIT_INDEX_FILE: join(scratch.path, "index") };
      git(["read-tree", tip], { env });
      for (const path of paths) {
        const entry = git(["ls-tree", this.base, "--", `:(literal)${path}`]).trim();
        git(["update-index", "--index-info"], { env, input: entry.length === 0 ? `0 ${"0".repeat(40)}\t${path}\n` : `${entry}\n` });
      }
      const tree = git(["write-tree"], { env }).trim();
      return git(["commit-tree", tree, "-p", tip, "-m", "Put back what is out of reach"]).trim();
    } finally {
      scratch.remove();
    }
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
          for (const path of worktrees.stagedNames(folder, from).filter((name) => /\.(?:tsx?|cs)$/.test(name))) {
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
      const broken = guardRepair(patch, names, reachOf(plan));
      if (broken.length > 0) {
        log(`Repair ${this.repairId}: round ${round} breaks ${broken.length} rules.`);
        // A job cannot delete a file, so what it may not touch is put back for it.
        tip = this.withoutFiles(tip, outsideScope(patch, reachOf(plan)));
        feedback = { source: "the rules", text: `${broken.join("\n")}\nThe files out of reach were put back.` };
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
      const problem = await check({ worktrees, repositoryRoot, folder: join(this.folder, `check-${round}`), base: this.base, tip, tests, node }).catch((error: unknown) => {
        if (this.dependencies.signal?.aborted === true || !(error instanceof SetupError)) throw error;
        // Recorded: the same machine would fail again after the same paid work.
        throw new Ended("gave_up", `the change could not be checked on this machine: ${error.message}`);
      });
      if (problem === null) {
        return { tip, change: { repairId: this.repairId, plan, summary, reviews, files: patch.files.map((file) => file.path), tests } };
      }
      feedback = { source: "checks", text: problem };
    }
    throw new Ended("gave_up", `no change passed within ${maximumRounds} rounds; the last did not pass ${feedback?.source}: ${feedback?.text.slice(0, 1000)}`);
  }
}

const roles: readonly (readonly [string, JobKind])[] = [["Found the cause", "self-plan"], ["Wrote the change and its test", "self-dev"], ["Reviewed it", "self-review"]];

/** How long an approved repair is tried to be published. */
const waitingMilliseconds = 7 * 86_400_000;

const waitsForReview = (pullRequest: string) => `the proposal ${pullRequest} waits for a review. It changes the code that judges the loop, so the loop may not merge it: merge or close it, then go on with the loop`;

/** What the loop does next: go on with the code the checkout now holds, or stay stopped. */
export type RepairResult = { readonly goOn: boolean; readonly reason: string };

/**
 * After a failure of the loop: takes a newer program from the default branch when there is one; else finds the cause,
 * repairs it within the loop's reach, publishes the repair as a pull request, merges it once CI passed and brings it into
 * the checkout. A cause in the code that judges the loop only gets a proposal: a pull request that the loop leaves open and
 * stays stopped for. What fails is the result; the loop then stays stopped, as without it. Only an interruption is an error.
 */
export async function repairAfter(dependencies: SelfRepairDependencies, failure: LoopFailure): Promise<RepairResult> {
  const { host, selfFolder, now, log, signal, names, settings } = dependencies;
  const signature = signatureOf(failure);
  let repair: Repair | null = null;
  const record = (change: Partial<Repair>) => {
    repair = { ...repair!, ...change };
    recordRepair(selfFolder, repair);
  };
  const end = (outcome: Repair["outcome"], reason: string | null) => record({ outcome, reason, endedUtc: now().toISOString() });
  const changePath = (id: string) => join(selfFolder, id, "change.json");
  /** Publishes an approved change; what a wait or a failure of GitHub interrupts goes on from here after the next failure. */
  const publish = async (change: SelfChange, commit: string, branch: string) => {
    await waitForOthers(dependencies, selfBranch(change));
    const opened = openSelfChange(dependencies, change, commit, branch, names);
    record({ pullRequest: opened.url });
    if (reachOf(change.plan) === "proposal") {
      record({ outcome: "proposed", reason: null });
      return;
    }
    log(`Repair ${change.repairId}: ${opened.url} is open; waiting for CI.`);
    await mergeSelfChange(dependencies, opened, commit);
    end("merged", null);
  };
  /** Records what became of the proposals; returns those that still wait for a review. */
  const settleProposals = (): readonly Repair[] => {
    const proposed = readRepairs(selfFolder).filter((item) => item.outcome === "proposed");
    if (proposed.length === 0) return [];
    const pulls = host.list();
    return proposed.filter((item) => {
      const pull = pulls.find((other) => other.url === item.pullRequest);
      if (pull?.state === "OPEN") return true;
      recordRepair(selfFolder, { ...item, endedUtc: now().toISOString(), ...(pull?.state === "MERGED" ? { outcome: "merged" as const } : { outcome: "not_merged" as const, reason: "its proposal was closed without a merge" }) });
      return false;
    });
  };
  const fetched = () => {
    const branch = host.defaultBranch();
    const commit = host.fetch(branch);
    if (commit === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
    return { branch, commit };
  };
  const update = () => {
    const { branch, commit } = fetched();
    dependencies.update(commit, branch);
  };
  try {
    const [plans, writes, reviews] = roles.map(([, kind]) => settings.jobs[kind]);
    if (writes!.provider === reviews!.provider && writes!.model === reviews!.model) return { goOn: false, reason: "the profile gives self-dev and self-review the same model" };
    // An approved repair whose publishing was interrupted goes first. Whatever becomes of it, a newer program is still taken.
    let unfinished: string | null = null;
    const waiting = readRepairs(selfFolder).filter((item) => item.outcome === "waiting").at(-1);
    if (waiting !== undefined) {
      repair = waiting;
      const { repairId, commit } = waiting;
      const change = textOf(changePath(repairId));
      const approved = change === null ? null : JSON.parse(change) as SelfChange;
      const isKept = approved !== null && commit !== null && dependencies.git(["for-each-ref", "--format=%(objectname)", `refs/${selfBranch(approved)}`]).trim() === commit;
      if (approved === null || !isKept) end("gave_up", "its record or commit is gone");
      else if (now().getTime() - Date.parse(waiting.startedUtc) > waitingMilliseconds) end("not_merged", `it could not be published within a week: ${waiting.reason ?? "unknown"}`);
      else {
        try {
          await publish(approved, commit, host.defaultBranch());
        } catch (error) {
          if (signal?.aborted === true || !(error instanceof NotMerged || isExpected(error))) throw error;
          if (error instanceof NotMerged && !(error instanceof StillWaiting)) end("not_merged", error.message);
          else {
            record({ reason: error.message });
            unfinished = `repair ${repairId} still waits to be merged (${error.message})`;
          }
        }
      }
      repair = null;
    }
    const proposals = settleProposals();
    const { branch, commit: base } = fetched();
    const blocker = dependencies.blocker(base, branch);
    if (blocker !== null) return { goOn: false, reason: proposals.length === 0 ? blocker : `${blocker}; and ${waitsForReview(proposals.at(-1)!.pullRequest!)}` };
    if (dependencies.bringsProgram(base)) {
      update();
      return { goOn: true, reason: `${branch} held a newer program, which the loop now runs` };
    }
    if (unfinished !== null) return { goOn: false, reason: unfinished };
    // One proposal at a time: nothing else is looked at while one is open.
    const open = proposals.at(-1);
    if (open !== undefined) return { goOn: false, reason: waitsForReview(open.pullRequest!) };
    const differs = dependencies.programDiffers(base);
    if (differs.length > 0) return { goOn: false, reason: `the program here is not the one on ${branch}: ${differs.slice(0, 5).join(", ")}` };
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
    const { tip, change: made } = await work.change(plan);
    const change: SelfChange = { ...made, models: [plans, writes, reviews].map((choice, index) => ({ step: roles[index]![0], model: choice!.model })) };
    const commit = commitSelfChange(dependencies.git, change, base, tip);
    writeFileSync(changePath(repairId), JSON.stringify(change, null, 2));
    // Keeps the commit from git's cleaning until its branch is pushed.
    dependencies.git(["update-ref", `refs/${selfBranch(change)}`, commit]);
    record({ commit, outcome: "waiting" });
    await publish(change, commit, branch);
    if (reachOf(plan) === "proposal") return { goOn: false, reason: waitsForReview((repair as Repair).pullRequest!) };
    update();
    return { goOn: true, reason: `${(repair as Repair).pullRequest} repaired "${plan.title}"` };
  } catch (error) {
    if (signal?.aborted === true) throw error;
    const known = error instanceof Ended || error instanceof NotMerged || isExpected(error);
    const reason = known ? (error as Error).message : (error as Error).stack ?? String(error);
    const last = repair as Repair | null;
    // A usage limit and a failure of git or GitHub do not speak against another try; an approved change keeps waiting.
    if (last !== null && last.outcome !== "merged" && last.outcome !== "proposed") {
      if (error instanceof Ended) end(error.outcome, reason);
      else if (error instanceof NotMerged && !(error instanceof StillWaiting)) end("not_merged", reason);
      else if (last.outcome === "waiting") record({ reason });
      else if (!known) end("gave_up", reason);
    }
    return { goOn: false, reason };
  }
}

/** The text of a file, or null when there is none. */
export function textOf(path: string): string | null {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

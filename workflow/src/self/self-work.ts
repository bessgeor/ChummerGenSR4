import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { z } from "zod";
import type { AgentSettings } from "../agents/agent-settings.js";
import type { BranchGit } from "../git/branch-git.js";
import { runGoalJob, type GoalJobDependencies, type GoalJobRequest } from "../goal/goal-jobs.js";
import type { GoalChange } from "../goal/goal-schemas.js";
import { SetupError } from "../host/setup-error.js";
import { commitPatch, type Patch } from "../repair/patch.js";
import { ReviewOutputSchema, validateReview, type ReviewOutput } from "../repair/review.js";
import type { checkRepair, RunNode } from "./self-checks.js";
import type { Feedback, SelfPaths } from "./self-prompts.js";
import { guardRepair, isChangedTest, isNewTest, outsideScope, weakenedSince, type Reach } from "./self-scope.js";

export type SelfWorkDependencies = GoalJobDependencies & {
  readonly git: BranchGit;
  readonly store: BaseStore;
  readonly settings: AgentSettings;
  readonly repositoryRoot: string;
  /** The names of the machine and its user. */
  readonly names: readonly string[];
  readonly node: RunNode;
  readonly check: typeof checkRepair;
  readonly signal?: AbortSignal;
  /** Waits while no further job may start; a setup error when none may start any more. */
  readonly beforeJob?: () => Promise<void>;
};

type SelfRequest<T> = Pick<GoalJobRequest<T>, "kind" | "source" | "prompt" | "schema" | "validate" | "collect"> & { readonly context?: Readonly<Record<string, string>> };

/** The work ended without a change that may be published. */
export class Ended<O extends string = string> extends Error {
  /** `isCutShort`: a job or the machine failed, which says nothing about the change. */
  constructor(readonly outcome: O, message: string, readonly isCutShort = false) {
    super(message);
  }
}

/** What a kind of change to the program differs in from another. */
export type SelfTask<C extends GoalChange> = {
  readonly reach: Reach;
  readonly schema: z.ZodType<C>;
  readonly validate: (output: C) => readonly string[];
  readonly rounds: number;
  /** A change that is revised, and what speaks against it. */
  readonly from?: { readonly tip: string; /** What an earlier revision of it left unfinished, to go on from. */ readonly left?: string; readonly feedback: Feedback };
  /** Learns what the last round left open before the next one starts. */
  readonly leftOpen?: (feedback: Feedback) => void;
  readonly dev: (paths: SelfPaths, feedback: Feedback | null) => string;
  readonly review: (paths: SelfPaths, diff: string, earlier: readonly ReviewOutput[], output: C, /** What a revision changes in the change it is made from. */ since: string | null) => string;
  /** Adds what the program makes from the change itself, such as generated code: the new commit, or why it cannot. */
  readonly complete?: (tip: string, patch: Patch, round: number) => Promise<{ readonly tip: string } | { readonly problem: string }>;
  /** What the checked change does not show in use, or null. */
  readonly prove?: (tip: string, output: C, round: number) => Promise<string | null>;
};

export type MadeChange<C> = { readonly output: C; readonly tip: string; readonly summary: string; readonly reviews: readonly ReviewOutput[]; readonly files: readonly string[]; readonly tests: readonly string[] };

export type SelfWorkInput = {
  readonly id: string;
  readonly base: string;
  /** Where the logs, patches and checks go. */
  readonly folder: string;
  readonly subject: string;
  readonly promptVersion: string;
  /** Folders of the run that the jobs may read. */
  readonly readable: readonly string[];
  readonly context: Readonly<Record<string, string>>;
};

/** The branch the developer of a change works on; it stays with what was written last. */
export const workBranch = (id: string) => `workflow/${id}/self`;

/** A change of the program by its own jobs: a plan, a change with its test, the program's rules, a review and the checks. */
export class SelfWork {
  constructor(private readonly dependencies: SelfWorkDependencies, private readonly input: SelfWorkInput) {}

  private async ask<T>(request: SelfRequest<T>) {
    const { dependencies, input } = this;
    await dependencies.beforeJob?.();
    const result = await runGoalJob<T>(dependencies, dependencies.store, {
      ...request, threadId: input.id, options: { agents: dependencies.settings }, subject: input.subject, work: { kind: "self-repair", promptVersion: input.promptVersion },
      logFolder: join(input.folder, "logs"), context: { ...input.context, ...request.context }, readable: input.readable,
      ...(dependencies.signal === undefined ? {} : { signal: dependencies.signal }),
    });
    // A usage limit is no answer: nothing is recorded against the failure.
    if (result.status === "quota") throw new SetupError(`${request.kind} met a usage limit of ${result.provider}: ${result.reason}`);
    return result;
  }

  async answer<T>(request: SelfRequest<T>): Promise<T> {
    const result = await this.ask<T>(request);
    if (result.status === "failed") throw new Ended("gave_up", `${request.kind} failed: ${result.reason}`, true);
    return result.output;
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
        const entry = git(["ls-tree", this.input.base, "--", `:(literal)${path}`]).trim();
        git(["update-index", "--index-info"], { env, input: entry.length === 0 ? `0 ${"0".repeat(40)}\t${path}\n` : `${entry}\n` });
      }
      const tree = git(["write-tree"], { env }).trim();
      return git(["commit-tree", tree, "-p", tip, "-m", "Put back what is out of reach"]).trim();
    } finally {
      scratch.remove();
    }
  }

  /** The reviewed and checked change, as the developer's last commit. */
  async change<C extends GoalChange>(task: SelfTask<C>): Promise<MadeChange<C>> {
    const { worktrees, names, log, node, repositoryRoot, check } = this.dependencies;
    const { id, base, folder } = this.input;
    const reviews: ReviewOutput[] = [];
    const revised = task.from;
    let tip = revised?.left ?? revised?.tip ?? base;
    if (revised?.left !== undefined) tip = this.withoutFiles(tip, outsideScope(commitPatch(worktrees, base, tip, join(folder, "left")), task.reach));
    let feedback: Feedback | null = revised?.feedback ?? null;
    for (let round = 1; round <= task.rounds; round++) {
      const from = tip;
      if (round > 1 && feedback !== null) task.leftOpen?.(feedback);
      const written = await this.ask<C>({
        kind: "self-dev", source: { commit: from, branch: workBranch(id) }, schema: task.schema, validate: task.validate,
        prompt: (paths) => task.dev(paths, feedback),
        collect: (source) => {
          // An editor on Windows may end lines its own way; the repository's sources end them with a line feed.
          for (const path of worktrees.stagedNames(source, from).filter((name) => /\.(?:tsx?|cs)$/.test(name))) {
            const text = textOf(join(source, path));
            if (text?.includes("\r\n") === true) writeFileSync(join(source, path), text.replaceAll("\r\n", "\n"));
          }
          tip = worktrees.commitAll(source, `Change ${id}, round ${round}\n`) ?? from;
        },
      });
      if (written.status === "failed") {
        feedback = { source: "job", text: `The job did not finish: ${written.reason}${feedback === null ? "" : `\nStill open: ${(feedback as Feedback).text}`}` };
        continue;
      }
      const { outcome, reason, summary } = written.output;
      if (outcome === "stuck") throw new Ended("gave_up", `the developer could not make the change: ${reason}`);
      let patch = commitPatch(worktrees, base, tip, join(folder, `round-${round}`));
      const since = revised === undefined ? null : commitPatch(worktrees, revised.tip, tip, join(folder, `round-${round}-since`));
      if (since !== null && since.files.length === 0) {
        feedback = { source: "the revision", text: `You changed nothing. Change what is needed, or answer "stuck" with the reason when nothing is.\n${revised!.feedback.text}` };
        continue;
      }
      const broken = [...guardRepair(patch, names, task.reach, join(folder, `round-${round}`)), ...(since === null ? [] : weakenedSince(since, join(folder, `round-${round}-since`)))];
      if (broken.length > 0) {
        log(`Change ${id}: round ${round} breaks ${broken.length} rules.`);
        // A job cannot delete a file, so what it may not touch is put back for it.
        tip = this.withoutFiles(tip, outsideScope(patch, task.reach));
        feedback = { source: "the rules", text: `${broken.join("\n")}\nThe files out of reach were put back.` };
        continue;
      }
      if (task.complete !== undefined) {
        const completed = await task.complete(tip, patch, round);
        if ("problem" in completed) {
          feedback = { source: "the generated code", text: completed.problem };
          continue;
        }
        if (completed.tip !== tip) patch = commitPatch(worktrees, base, completed.tip, join(folder, `round-${round}-complete`));
        tip = completed.tip;
      }
      // Read before it runs: the checks execute the change on this machine.
      const review = await this.answer<ReviewOutput>({
        kind: "self-review", source: { commit: tip, branch: null }, context: { "change.diff": patch.text }, schema: ReviewOutputSchema, validate: validateReview,
        prompt: (paths) => task.review(paths, `${patch.text}\nThe author's reason: ${reason}`, reviews, written.output, since?.text ?? null),
      });
      reviews.push(review);
      if (review.verdict === "revise") {
        feedback = { source: "review", text: review.findings.map((finding) => `- ${finding}`).join("\n") };
        continue;
      }
      const tests = patch.files.filter(isNewTest).map((file) => file.path);
      const existing = patch.files.filter(isChangedTest).map((file) => file.path);
      const problem = await check({ worktrees, repositoryRoot, folder: join(folder, `check-${round}`), base, tip, tests, existing, isAbility: task.reach === "ability", node }).catch((error: unknown) => {
        if (this.dependencies.signal?.aborted === true || !(error instanceof SetupError)) throw error;
        // Recorded: the same machine would fail again after the same paid work.
        throw new Ended("gave_up", `the change could not be checked on this machine: ${error.message}`, true);
      });
      if (problem !== null) {
        feedback = { source: "checks", text: problem };
        continue;
      }
      const unproven = await task.prove?.(tip, written.output, round) ?? null;
      if (unproven === null) return { tip, output: written.output, summary, reviews, files: patch.files.map((file) => file.path), tests };
      feedback = { source: "its use in the real app", text: unproven };
    }
    throw new Ended("gave_up", `no change passed within ${task.rounds} rounds; the last did not pass ${feedback?.source}: ${feedback?.text.slice(0, 1000)}`, feedback?.source === "job");
  }
}

/** The text of a file, or null when there is none. */
export function textOf(path: string): string | null {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

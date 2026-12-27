import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { z } from "zod";
import type { AgentSettings } from "../agents/agent-settings.js";
import type { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import type { OpenSpecCli } from "../fixes/fix-archiver.js";
import type { BranchGit } from "../git/branch-git.js";
import { runGoalJob, type GoalJobDependencies, type GoalJobRequest } from "../goal/goal-jobs.js";
import type { GoalChange } from "../goal/goal-schemas.js";
import { SetupError } from "../host/setup-error.js";
import { commitPatch, type Patch } from "../repair/patch.js";
import {
  developRound, newWork, reviewRound, sendBack, type Bench, type ChangeWork, type DeveloperAnswer, type JobEnd, type Next, type RoundRules,
} from "../repair/develop-review.js";
import { allOpen, joined, type FindingRules } from "../repair/open-findings.js";
import { rulesOfFiles, rulesOfFolders, type ReviewRule } from "../repair/review-rules.js";
import { ReviewOutputSchema, validateReview, type ReviewOutput } from "../repair/review.js";
import { compileProblem, type checkRepair, type RunNode } from "./self-checks.js";
import type { Feedback, SelfPaths } from "./self-prompts.js";
import { specsProblem } from "./self-record.js";
import { recordFolder, type SpecsTask } from "./self-specs.js";
import { guardRepair, isChangedTest, isNewTest, outsideScope, sizeOf, weakenedSince, type Reach, type Size } from "./self-scope.js";

export type SelfWorkDependencies = GoalJobDependencies & {
  readonly git: BranchGit;
  readonly store: BaseStore;
  readonly settings: AgentSettings;
  readonly repositoryRoot: string;
  /** The names of the machine and its user. */
  readonly names: readonly string[];
  readonly node: RunNode;
  readonly check: typeof checkRepair;
  /** The rules that the goals in force have for a reviewer. */
  readonly reviewRules: () => readonly ReviewRule[];
  /** Makes and checks the OpenSpec changes of its work. */
  readonly openSpec: OpenSpecCli;
  /** Waits after a usage limit, and then the job it stopped runs again. */
  readonly quota: Pick<QuotaWaiter, "processId" | "wait" | "reset">;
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
  /** The OpenSpec change that gets its text for the specs; none for a repair. */
  readonly specs?: SpecsTask;
  /** A change that is revised, and what speaks against it. */
  readonly from?: { readonly tip: string; /** What an earlier revision of it left unfinished, to go on from. */ readonly left?: { readonly tip: string; readonly why: string }; readonly feedback: Feedback };
  /** Learns after each round that did not pass what is open, and what the round's job answered last. */
  readonly leftOpen?: (feedback: Feedback, last: C | null) => void;
  /**
   * `now` is the size of the change so far, null before there is one, what the last round answered, and the goals' rules for
   * what the change may touch.
   */
  readonly dev: (paths: SelfPaths, feedback: Feedback | null, now: { readonly size: Size | null; readonly last: C | null; readonly goalRules: readonly ReviewRule[] }) => string;
  readonly review: (paths: SelfPaths, diff: string, earlier: readonly ReviewOutput[], output: C, /** What a revision changes in the change it is made from. */ since: string | null, goalRules: readonly ReviewRule[]) => string;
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

/** The steps a round passes, in this order. */
const steps = ["the rules", "the generated code", "compiling", "review", "checks", "its use in the real app"] as const;
type Step = (typeof steps)[number];
const severalParts: readonly Step[] = ["checks", "its use in the real app"];

/** How the rounds of a change of the program end: whoever refuses it, until they are used. */
const selfRules = (rounds: number, standing: readonly string[]): RoundRules & { readonly findings: FindingRules } => ({
  rounds, refusals: Infinity, afterLastRefusal: "give-up", failedReview: "give-up", failedRound: "again", declinedRevision: "give-up",
  findings: { steps, severalParts, standing },
});

/** Why a step sends the change back, and the commit to go on from when it is another one. */
type Refusal = { readonly source: Step | "the revision"; readonly problem: string; readonly tip?: string };

/** Where a change stands between two jobs. */
type SelfRound<C> = ChangeWork & {
  readonly tip: string;
  /** What the developer's last job that finished answered. */
  readonly last: C | null;
  /** The change as the review and the checks see it, and what a revision changes in the change it is made from. */
  readonly patch: Patch | null;
  readonly since: Patch | null;
};

/** How much of each open point is kept in the records. */
const keptOfPoint = 1_500;

/** Where the files lie that a change of the program may touch, besides its record. */
const changedFolders = ["workflow/", "parity/", "contracts/"];

/** The branch the developer of a change works on; it stays with what was written last. */
export const workBranch = (id: string) => `workflow/${id}/self`;

/** A change of the program by its own jobs: a plan, a change with its test, the program's rules, a review and the checks. */
export class SelfWork {
  constructor(private readonly dependencies: SelfWorkDependencies, private readonly input: SelfWorkInput) {}

  private async ask<T>(request: SelfRequest<T>) {
    const { dependencies, input } = this;
    const { quota } = dependencies;
    for (;;) {
      await dependencies.beforeJob?.();
      const result = await runGoalJob<T>(dependencies, dependencies.store, {
        ...request, threadId: input.id, options: { agents: dependencies.settings }, subject: input.subject, work: { kind: "self-repair", promptVersion: input.promptVersion },
        logFolder: join(input.folder, "logs"), context: { ...input.context, ...request.context }, readable: input.readable,
        ...(dependencies.signal === undefined ? {} : { signal: dependencies.signal }),
      });
      if (result.status !== "quota") {
        quota.reset();
        return result;
      }
      // A usage limit is no answer, and the jobs before it stay done: only this one runs again.
      dependencies.log(`${request.kind} met a usage limit of ${result.provider}: ${result.reason}`);
      await quota.wait([quota.processId], dependencies.signal);
    }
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
    const { worktrees } = this.dependencies;
    const { base, folder } = this.input;
    const revised = task.from;
    let tip = revised?.left?.tip ?? revised?.tip ?? base;
    if (revised?.left !== undefined) tip = this.withoutFiles(tip, outsideScope(commitPatch(worktrees, base, tip, join(folder, "left")), task.reach));
    // The program can tell of neither whether it was answered.
    const before = revised?.left === undefined ? [] : [`what an earlier revision left open, whose work your folder holds: ${revised.left.why}`];
    const asked = revised === undefined ? [] : [`${revised.feedback.source}, which the whole change has to answer:\n${revised.feedback.text}`];
    const rules = selfRules(task.rounds, [...asked, ...before]);
    const left = ({ open }: ChangeWork) => allOpen(rules.findings, open!, [], keptOfPoint);
    const bench: Bench<SelfRound<C>> = {
      develop: (work) => this.develop(task, work),
      review: (work) => this.review(task, work),
      sentBack: (work) => task.leftOpen?.(left(work), work.last),
    };
    const feedback = revised === undefined ? null : { ...joined(revised.feedback, before), folders: [] };
    let next: Next<SelfRound<C>> = { to: "develop", work: { ...newWork, feedback, tip, last: null, patch: null, since: null } };
    for (;;) {
      if (next.to === "develop") next = await developRound(bench, rules, next.work);
      else if (next.to === "review") next = await reviewRound(bench, rules, next.work);
      else if (next.to === "check" || next.to === "pass") {
        const { work }: { work: SelfRound<C> } = next;
        const judged: SelfRound<C> | Refusal = next.to === "check" ? await this.keepRules(task, work) : await this.prove(task, work);
        if ("problem" in judged) next = sendBack({ ...work, tip: judged.tip ?? work.tip }, { source: judged.source, text: judged.problem, folders: [] }, rules, bench.sentBack);
        else if (next.to === "check") next = { to: "review", work: judged };
        else {
          const files = judged.patch!.files;
          return {
            tip: judged.tip, output: judged.last!, summary: judged.summary!, reviews: judged.reviews,
            files: files.map((file) => file.path), tests: files.filter(isNewTest).map((file) => file.path),
          };
        }
      } else if (next.to === "give-up") {
        const end = left(next.work);
        throw new Ended("gave_up", `no change passed within ${task.rounds} rounds; the last did not pass ${end.source}: ${end.text.slice(0, 1000)}`, end.source === "job");
      } else throw new Error("A usage limit is waited for inside the job, so none holds a round.");
    }
  }

  /** The developer's work becomes a commit also when the job did not finish. */
  private async develop<C extends GoalChange>(task: SelfTask<C>, work: SelfRound<C>): Promise<JobEnd<SelfRound<C>, DeveloperAnswer>> {
    const { worktrees } = this.dependencies;
    const { id, base, folder } = this.input;
    const { tip: from, feedback, last } = work;
    const round = work.rounds + 1;
    let tip = from;
    const goalRules = rulesOfFolders(this.dependencies.reviewRules(), changedFolders);
    const size = from === base ? null : sizeOf(commitPatch(worktrees, base, from, join(folder, `round-${round}-start`)), task.reach);
    const written = await this.ask<C>({
      kind: "self-dev", source: { commit: from, branch: workBranch(id) }, schema: task.schema, validate: task.validate,
      prompt: (paths) => task.dev(paths, feedback, { size, last, goalRules }),
      collect: (source) => {
        // An editor on Windows may end lines its own way; the repository's sources end them with a line feed.
        for (const path of worktrees.stagedNames(source, from).filter((name) => /\.(?:tsx?|cs|md)$/.test(name))) {
          const text = textOf(join(source, path));
          if (text?.includes("\r\n") === true) writeFileSync(join(source, path), text.replaceAll("\r\n", "\n"));
        }
        tip = worktrees.commitAll(source, `Change ${id}, round ${round}\n`) ?? from;
      },
    });
    if (written.status === "failed") return { kind: "failed", work: { ...work, tip }, reason: written.reason };
    const { outcome, reason, summary } = written.output;
    if (outcome === "stuck") throw new Ended("gave_up", `the developer could not make the change: ${reason}`);
    // Whether the source changed is the rules' to say.
    return { kind: "answered", work: { ...work, tip, last: written.output }, answer: { made: true, moved: true, changed: true, reason, summary } };
  }

  /** What a program can say of the change before anyone reads it; it also adds what is made from the change. */
  private async keepRules<C extends GoalChange>(task: SelfTask<C>, work: SelfRound<C>): Promise<SelfRound<C> | Refusal> {
    const { worktrees, names, log, node, repositoryRoot } = this.dependencies;
    const { id, base, folder } = this.input;
    const { rounds: round, tip } = work;
    const revised = task.from;
    const patch = commitPatch(worktrees, base, tip, join(folder, `round-${round}`));
    const since = revised === undefined ? null : commitPatch(worktrees, revised.tip, tip, join(folder, `round-${round}-since`));
    if (since !== null && since.files.length === 0) return { source: "the revision", problem: 'You changed nothing. Change what is needed, or answer "stuck" with the reason when nothing is.' };
    const broken = [...guardRepair(patch, names, task.reach, join(folder, `round-${round}`)), ...(since === null ? [] : weakenedSince(since, join(folder, `round-${round}-since`)))];
    const { specs } = task;
    const strays = specs === undefined ? [] : patch.files.map((file) => file.path).filter((path) => path.startsWith("openspec/") && !path.startsWith(`${recordFolder(specs.name)}/`));
    broken.push(...strays.map((path) => `${path}: the text for the specs goes to ${recordFolder(specs!.name)}/specs/`));
    if (broken.length > 0) {
      log(`Change ${id}: round ${round} breaks ${broken.length} rules.`);
      // A job cannot delete a file, so what it may not touch is put back for it.
      return { source: "the rules", problem: `${broken.join("\n")}\nThe files out of reach were put back.`, tip: this.withoutFiles(tip, [...new Set([...outsideScope(patch, task.reach), ...strays])]) };
    }
    const unclear = specs === undefined ? null : await this.onMachine((async () => specsProblem(this.dependencies, specs, base, tip))());
    if (unclear !== null) return { source: "the rules", problem: unclear };
    const completed = await task.complete?.(tip, patch, round) ?? { tip };
    if ("problem" in completed) return { source: "the generated code", problem: completed.problem };
    const whole = completed.tip === tip ? patch : commitPatch(worktrees, base, completed.tip, join(folder, `round-${round}-complete`));
    // Compiling runs nothing of the change, and a review of what does not compile would be paid for in vain.
    const request = { worktrees, repositoryRoot, folder: join(folder, `compile-${round}`), base, tip: completed.tip, node };
    const problem = await this.onMachine(compileProblem(request, whole.files.map((file) => file.path)));
    if (problem !== null) return { source: "compiling", problem, tip: completed.tip };
    return { ...work, tip: completed.tip, patch: whole, since };
  }

  /** What a step on this machine finds; a machine that cannot do it ends the work. */
  private onMachine(found: Promise<string | null>): Promise<string | null> {
    return found.catch((error: unknown) => {
      if (this.dependencies.signal?.aborted === true || !(error instanceof SetupError)) throw error;
      // Recorded: the same machine would fail again after the same paid work.
      throw new Ended("gave_up", `the change could not be checked on this machine: ${error.message}`, true);
    });
  }

  /** Read before it runs: the checks execute the change on this machine. */
  private async review<C extends GoalChange>(task: SelfTask<C>, work: SelfRound<C>): Promise<JobEnd<SelfRound<C>, ReviewOutput>> {
    const { patch, since, reviews } = work;
    const last = work.last!;
    const goalRules = rulesOfFiles(this.dependencies.reviewRules(), patch!.files.map((file) => file.path));
    const answer = await this.answer<ReviewOutput>({
      kind: "self-review", source: { commit: work.tip, branch: null }, context: { "change.diff": patch!.text }, schema: ReviewOutputSchema, validate: validateReview,
      prompt: (paths) => task.review(paths, `${patch!.text}\nThe author's reason: ${last.reason}`, reviews, last, since?.text ?? null, goalRules),
    });
    return { kind: "answered", work, answer };
  }

  /** The checks of the approved change, and its use. */
  private async prove<C extends GoalChange>(task: SelfTask<C>, work: SelfRound<C>): Promise<SelfRound<C> | Refusal> {
    const { worktrees, node, repositoryRoot, check } = this.dependencies;
    const { base, folder } = this.input;
    const { rounds: round, tip } = work;
    const files = work.patch!.files;
    const tests = files.filter(isNewTest).map((file) => file.path);
    const existing = files.filter(isChangedTest).map((file) => file.path);
    const problem = await this.onMachine(check({ worktrees, repositoryRoot, folder: join(folder, `check-${round}`), base, tip, tests, existing, isAbility: task.reach === "ability", node }));
    if (problem !== null) return { source: "checks", problem };
    const unproven = await task.prove?.(tip, work.last!, round) ?? null;
    return unproven === null ? work : { source: "its use in the real app", problem: unproven };
  }
}

/** The text of a file, or null when there is none. */
export function textOf(path: string): string | null {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { PlannedCase } from "../cases/case-plan.js";
import { heldReason, type CoverageInput, type CoverageService } from "../coverage/coverage-service.js";
import { libraryFolder } from "../compiled-source.js";
import { requireRecordedSource, requireSameSource } from "../diagnosis/candidate-source.js";
import type { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { createSourceSnapshot, type Git } from "../diagnosis/source-snapshot.js";
import { sourceMessage, threadBranches, threadSource } from "../git/thread-source.js";
import type { BranchGit } from "../git/branch-git.js";
import { editsMissingFrom } from "../git/integration.js";
import { SetupError } from "../host/setup-error.js";
import type { RunOptions } from "../options/run-options.js";
import type { InputFingerprints } from "../steps/input-fingerprints.js";
import { writeDocument } from "../steps/write-document.js";
import type {
  AcceptedState,
  ClusterWidening,
  WideningUpdate,
} from "../widening/cluster-widening.js";
import type { CandidateRun, WideningService } from "../widening/widening-service.js";
import { acceptedCommit } from "../widening/widening-service.js";
import {
  currentGoal,
  GoalFileSchema,
  type CoverageGoal,
  type GoalFile,
  type SourceGoal,
} from "./goal-file.js";
import { goalHistory, mayPrepare, plannedTests, tunedSize } from "./goal-history.js";
import type { GoalHost } from "./goal-host.js";
import { runGoalJob, type GoalJobDependencies } from "./goal-jobs.js";
import {
  goalJobInputPath,
  goalPrompt,
  keepGoalJobInput,
  type GoalQuestion,
} from "./goal-job-input.js";
import { goalDocument } from "./goal-report.js";
import type { GoalPhase, GoalState, GoalStep } from "./goal-state.js";
import { testBaseline } from "./goal-tests.js";
import { GoalStepEnd } from "./goal-step-end.js";
import { GoalStepJobs } from "./goal-step-jobs.js";
import { GoalStepProof } from "./goal-step-proof.js";
import {
  assessReport,
  describeAssessment,
  remaining,
  type ModelAssessment,
} from "./model-assessment.js";
import { ReviewOutputSchema, validateReview } from "../repair/review.js";
import type { ReviewRule } from "../repair/review-rules.js";

export type GoalDependencies = GoalJobDependencies & {
  readonly repositoryRoot: string;
  readonly threadFolder: (threadId: string) => string;
  readonly host: GoalHost;
  /** The folder of the app that a thread's own captures compare with the original. */
  readonly capturedApp: string;
  readonly git: BranchGit;
  /** The repository's git for the snapshot of its working tree. */
  readonly sourceGit: Git;
  readonly quota: QuotaWaiter;
  readonly coverage: Pick<CoverageService, "measure" | "compare">;
  readonly widening: Pick<
    WideningService,
    "firstAccepted" | "acceptedBuild" | "widen" | "promote" | "rollBack" | "finish"
  >;
  /** The goals that were met and that no step may break. */
  readonly guarded: () => readonly SourceGoal[];
  /** The met coverage goals whose ways a step's source and the thread's cases break, with what. */
  readonly brokenWays: (
    source: string,
    suite: readonly PlannedCase[],
  ) => readonly { readonly goal: string; readonly text: string }[];
  /** The rules that the goals in force have for a reviewer. */
  readonly reviewRules: () => readonly ReviewRule[];
  readonly allCases: (caseFile: string) => readonly PlannedCase[];
};

/** The thread's state a step of the goal stage works with. */
export type GoalInput = {
  readonly threadId: string;
  readonly options: RunOptions;
  readonly fingerprints: InputFingerprints;
  readonly goal: GoalState;
  readonly accepted: AcceptedState;
  readonly widenings: Readonly<Record<string, ClusterWidening>>;
  readonly signal?: AbortSignal;
};

/** The same before it is known that the goal takes steps. */
export type GivenGoalInput = Omit<GoalInput, "goal"> & { readonly goal: GoalState<GoalFile> };

export type GoalPrepareInput = {
  readonly threadId: string;
  readonly options: RunOptions;
  readonly fingerprints: InputFingerprints;
  readonly candidateRuns: readonly CandidateRun[];
  readonly accepted: AcceptedState | null;
  /** The branch the thread started on, which its accepted steps are merged into. */
  readonly branch: string | null;
  readonly signal?: AbortSignal;
};

export type GoalFinishInput = {
  readonly threadId: string;
  readonly goal: GoalState<GoalFile>;
  readonly widenings: Readonly<Record<string, ClusterWidening>>;
  readonly accepted: AcceptedState | null;
  readonly earlierWidenings: readonly ClusterWidening[];
};

export type GoalPaths = { readonly goalPath: string; readonly wideningPath: string };

/** What a node of the goal stage changes in the thread's state. */
export type GoalUpdate = {
  readonly goal: GoalState<GoalFile>;
  readonly accepted?: AcceptedState;
  readonly widenings?: Readonly<Record<string, WideningUpdate>>;
};

function startOf<Goal extends GoalFile>(goal: Goal, next: GoalPhase): GoalState<Goal> {
  return {
    goal,
    status: "working",
    reason: null,
    next,
    coverage: null,
    waiting: null,
    spentMs: 0,
    assessment: null,
    first: null,
    audit: null,
    auditRecords: [],
    step: null,
    steps: [],
    testBaseline: null,
    savesBaseline: null,
  };
}

/** A goal's work in one thread: its assessment, its audit, and its steps one after another. */
export class GoalService {
  private readonly jobs: GoalStepJobs;
  private readonly proof: GoalStepProof;
  private readonly end: GoalStepEnd;

  constructor(private readonly dependencies: GoalDependencies) {
    this.jobs = new GoalStepJobs(dependencies);
    this.proof = new GoalStepProof(dependencies);
    this.end = new GoalStepEnd(dependencies);
  }

  private current<Goal extends GoalFile>(goal: Goal, schema: z.ZodType<Goal>): Goal {
    return currentGoal(this.dependencies.repositoryRoot, goal, schema);
  }

  private folder(threadId: string): string {
    return join(this.dependencies.threadFolder(threadId), "goal");
  }

  /**
   * The goal's state at its start, and the accepted source its first step starts from: the
   * thread's snapshot. A thread that only covers measures the coverage, and that is all.
   */
  async prepare(input: GoalPrepareInput): Promise<GoalUpdate> {
    const { threadId, options, signal } = input;
    if (options.goal == null)
      throw new Error("The goal stage ran in a thread without a goal.");
    const settings = { ...options.goal, file: this.current(options.goal.file, GoalFileSchema) };
    const { file } = settings;
    if (settings.coverage != null) return { goal: await this.cover(input, file, settings.coverage) };
    if (file.step === "discover") throw new Error(`The goal ${file.name} has nothing to cover.`);
    await this.dependencies.host.prepare(signal);
    const first = input.accepted ?? (await this.firstAccepted(input));
    const start = startOf(file, settings.comparison == null ? "assess" : "cover");
    const edits =
      input.branch === null || first.sourceCommit === undefined
        ? []
        : editsMissingFrom(this.dependencies.git, first.sourceCommit, input.branch);
    if (edits.length > 0) {
      const reason =
        `no step could be merged: ${edits.slice(0, 10).join(", ")} had edits that ` +
        `${input.branch} lacks. Commit them first.`;
      this.dependencies.log(`Goal ${file.name}: ${reason}`);
      return { accepted: first, goal: { ...start, status: "unmet", reason } };
    }
    // The shared candidate folder may hold another thread's build when this one is resumed.
    const accepted = await this.dependencies.widening.acceptedBuild(
      "goal",
      threadId,
      first,
      signal,
    );
    return { accepted, goal: start };
  }

  private async firstAccepted(input: GoalPrepareInput): Promise<AcceptedState> {
    const { repositoryRoot, sourceGit, git, widening, worktrees } = this.dependencies;
    const { threadId } = input;
    const { candidateSource } = input.fingerprints;
    const own = join(this.folder(threadId), "source");
    const known = worktrees.resolve(`refs/heads/${threadBranches.source(threadId)}`);
    if (known !== null) {
      // A repair, or this step before an interruption, made it from a snapshot. The person may have
      // committed since, so another snapshot could be on another commit.
      const made =
        git(["log", "-1", "--format=%B", known]).trim() === sourceMessage(threadId).trim();
      const folder = existsSync(own)
        ? own
        : join(this.dependencies.threadFolder(threadId), "diagnosis", "source");
      const base = made ? worktrees.parent(known) : known;
      return widening.firstAccepted(threadId, base, folder, input.candidateRuns);
    }
    requireRecordedSource(
      candidateSource,
      "only the workflow's build step records it. Start a new thread.",
    );
    // Diagnosis may have taken its own snapshot; both are of the source the candidate was built
    // from.
    const snapshot = await createSourceSnapshot(repositoryRoot, own, sourceGit);
    requireSameSource(
      candidateSource,
      snapshot.compiledIdentity,
      "the goal's steps would not start from the source the captures show. Start a new thread.",
    );
    threadSource(git, threadId, snapshot.commit, own, join(this.folder(threadId), "source.index"));
    return widening.firstAccepted(threadId, snapshot.commit, own, input.candidateRuns);
  }

  async waitForQuota(
    goal: GoalState<GoalFile>,
    signal?: AbortSignal,
  ): Promise<GoalState<GoalFile>> {
    await this.dependencies.quota.wait([goal.waiting!.processId], signal);
    return { ...goal, waiting: null };
  }

  /** Does the work of the phase that is due. */
  async run(phase: GoalPhase, given: GivenGoalInput, store: BaseStore): Promise<GoalUpdate> {
    const file = this.current(given.goal.goal, GoalFileSchema);
    if (file.step === "discover") throw new Error(`The goal ${file.name} takes no steps.`);
    const input: GoalInput = { ...given, goal: { ...given.goal, goal: file } };
    if (input.goal.next !== phase)
      throw new Error(`The goal's next phase is ${input.goal.next}, not ${phase}.`);
    mkdirSync(this.folder(input.threadId), { recursive: true });
    switch (phase) {
      case "cover":
        return { goal: await this.compare(input) };
      case "assess":
        return { goal: await this.assess(input, store) };
      case "audit":
        return { goal: await this.audit(input, store) };
      case "test_baseline":
        return {
          goal: await testBaseline(
            this.dependencies,
            input,
            join(this.folder(input.threadId), "baseline"),
            plannedTests(await goalHistory(store, input.goal.goal.name)),
          ),
        };
      case "plan_step":
        return { goal: await this.jobs.plan(input, store) };
      case "challenge":
        return { goal: await this.jobs.challenge(input, store) };
      case "develop":
        return { goal: await this.jobs.develop(input, store) };
      case "check":
        return { goal: await this.proof.check(input) };
      case "review":
        return { goal: await this.jobs.review(input, store) };
      case "prove":
        return this.proof.prove(input);
      case "widen":
        return this.proof.widen(input);
      case "promote":
        return this.end.promote(input, store);
      case "roll_back":
        return this.end.rollBack(input, store);
    }
  }

  /**
   * Measures what the cases cover on the original app. The goal starts in the thread after the one
   * that meets the coverage goal, since this one captured no build.
   */
  private async cover(
    input: GoalPrepareInput,
    file: GoalFile,
    due: CoverageGoal,
  ): Promise<GoalState<GoalFile>> {
    const coverage = await this.dependencies.coverage.measure({
      ...this.captured(input),
      goal: due,
      app: this.dependencies.capturedApp,
    });
    if (coverage.met && file.name === due.name) {
      this.dependencies.log(`Goal ${file.name}: met.`);
      const reason = "the cases cover all it asks for";
      return { ...startOf(file, "cover"), coverage, status: "met", reason };
    }
    const reason = coverage.met
      ? `the goal ${coverage.goal} is met: the next thread compares the build with the original`
      : heldReason(coverage);
    this.dependencies.log(`Goal ${file.name}: ${reason}.`);
    return { ...startOf(file, "cover"), coverage, status: "unmet", reason };
  }

  /**
   * Compares the build with the original in every case before the first step: a step that starts
   * from a difference would hide it, and what only the build has was never run.
   */
  private async compare(input: GoalInput): Promise<GoalState> {
    const { goal, options, accepted, fingerprints } = input;
    const reason = await this.dependencies.coverage.compare({
      ...this.captured(input),
      goal: options.goal!.comparison!,
      app: join(accepted.build!, "bin"),
      source: fingerprints.candidateSource,
    });
    if (reason === null) return { ...goal, next: "assess" };
    return { ...goal, status: "unmet", reason };
  }

  /** What a thread's captures were taken under. */
  private captured(
    input: Pick<GoalInput, "threadId" | "options" | "fingerprints" | "signal">,
  ): Omit<CoverageInput, "goal" | "app"> {
    const { threadId, options, fingerprints, signal } = input;
    return {
      threadId,
      options,
      threadFolder: this.dependencies.threadFolder(threadId),
      conditions: [
        fingerprints.canonicalExecutable,
        fingerprints.canonicalSupport,
        fingerprints.overlay,
        fingerprints.captureTools,
        fingerprints.environment,
      ],
      ...(signal === undefined ? {} : { signal }),
    };
  }

  /**
   * Measures the accepted source, unless its step did, and decides what is next: the audit, a
   * step, or the end.
   */
  private async assess(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const { goal, options } = input;
    const settings = options.goal!;
    const assessment = await this.measure(input);
    this.dependencies.log(
      `Goal ${goal.goal.name}: ${describeAssessment(assessment)} at ${assessment.commit}.`,
    );
    const measured: GoalState = { ...goal, assessment, first: goal.first ?? assessment };
    if (remaining(assessment) === 0 && goal.audit === null) return { ...measured, next: "audit" };
    const unmet = (reason: string): GoalState => ({ ...measured, status: "unmet", reason });
    const last = goal.steps.at(-1);
    if (last?.stage === "plan")
      return unmet(`no next step was found: ${last.reason ?? "no reason"}`);
    if (goal.steps.length >= settings.steps)
      return unmet(`the thread took its ${settings.steps} steps`);
    if (goal.spentMs >= settings.budgetMinutes * 60_000) {
      return unmet(`the goal's ${settings.budgetMinutes} model minutes for a thread are spent`);
    }
    if (goal.testBaseline === null) return { ...measured, next: "test_baseline" };
    const history = await goalHistory(store, goal.goal.name);
    const number = goal.steps.length + 1;
    const id = `goal-${number}`;
    const step: GoalStep = {
      number,
      id,
      folder: join(this.folder(input.threadId), id),
      plan: null,
      challenges: [],
      sizeLimit: tunedSize(history),
      keptTests: goal.plannedTests ?? [],
      start: acceptedCommit(input.accepted),
      tip: null,
      unchecked: false,
      rounds: 0,
      summary: null,
      reply: null,
      feedback: null,
      reviews: [],
      after: null,
      change: null,
      style: null,
      testCounts: {},
      records: [],
      devRecord: null,
      savesRun: null,
      spentMs: 0,
      rejection: null,
    };
    this.dependencies.log(
      `Goal ${goal.goal.name}: step ${number} of at most ${settings.steps}, about ` +
        `${step.sizeLimit} lines` +
        `${mayPrepare(history) ? "" : ", which must lower the number of uses"}.`,
    );
    return { ...measured, step, next: "plan_step" };
  }

  private async measure({ goal, accepted, threadId, signal }: GoalInput): Promise<ModelAssessment> {
    const commit = acceptedCommit(accepted);
    if (goal.assessment?.commit === commit) return goal.assessment;
    const output = join(this.folder(threadId), `model-${goal.steps.length}.json`);
    const report = await this.dependencies.host.closure({
      label: "goal assessment",
      app: join(accepted.build!, "bin"),
      goal: goal.goal,
      output,
      ...(signal === undefined ? {} : { signal }),
    });
    if (typeof report === "string")
      throw new SetupError(`The goal ${goal.goal.name} cannot be assessed: ${report}.`);
    return assessReport(goal.goal, commit, report, output);
  }

  /** Has an agent look for what the measure cannot see, before the goal is called met. */
  private async audit(input: GoalInput, store: BaseStore): Promise<GoalState> {
    const { goal, threadId, options, signal } = input;
    const { worktrees, log, quota } = this.dependencies;
    const assessment = goal.assessment!;
    const long = [...worktrees.blobs(assessment.commit)]
      .filter(([path]) => path.startsWith(libraryFolder) && path.endsWith(".cs"))
      .map(([path, blob]) => ({
        path,
        lines: worktrees.read(blob).toString("utf8").split("\n").length,
      }))
      .filter((file) => file.lines > goal.goal.preferences.maximumFileLines)
      .map((file) => `${file.path}: ${file.lines} lines`);
    const asked: GoalQuestion = {
      kind: "goal-audit",
      goal: goal.goal,
      assessment,
      longFiles: long,
    };
    const context = { "model.json": readFileSync(assessment.report, "utf8") };
    const result = await runGoalJob(this.dependencies, store, {
      kind: "goal-audit",
      threadId,
      options,
      subject: "goal",
      logFolder: join(this.folder(threadId), "logs"),
      source: { commit: assessment.commit, branch: null },
      context,
      prompt: (paths) => goalPrompt(asked, context, paths),
      keep: (recordId) =>
        keepGoalJobInput(
          goalJobInputPath(this.folder(threadId), threadId, recordId),
          recordId,
          assessment.commit,
          asked,
          context,
        ),
      schema: ReviewOutputSchema,
      validate: validateReview,
      ...(signal === undefined ? {} : { signal }),
    });
    const audited: GoalState = {
      ...goal,
      spentMs: goal.spentMs + result.chargedMs,
      auditRecords: [...goal.auditRecords, result.recordId],
    };
    if (result.status === "quota") {
      return {
        ...audited,
        waiting: {
          job: "goal-audit",
          provider: options.agents.jobs["goal-audit"].provider,
          since: this.dependencies.now().toISOString(),
          processId: quota.processId,
          message: result.reason,
        },
      };
    }
    quota.reset();
    // Without an audit nobody looked behind the measure, so the goal is not called met.
    if (result.status === "failed")
      return { ...audited, status: "unmet", reason: `the audit failed: ${result.reason}` };
    if (result.output.verdict === "approve") {
      log(`Goal ${goal.goal.name}: met; ${result.output.summary}`);
      return { ...audited, status: "met", reason: result.output.summary };
    }
    log(
      `Goal ${goal.goal.name}: the audit found ${result.output.findings.length} reasons why ` +
        "it is not met.",
    );
    return { ...audited, audit: result.output, next: "assess" };
  }

  /**
   * Writes the thread's `goal.json`, and its `widening.json` again with the comparisons of the
   * goal's steps.
   */
  finish({ threadId, goal, widenings, accepted, earlierWidenings }: GoalFinishInput): GoalPaths {
    const goalPath = join(this.dependencies.threadFolder(threadId), "goal.json");
    writeDocument(goalPath, goalDocument(threadId, goal));
    return {
      goalPath,
      wideningPath: this.dependencies.widening.finish(
        threadId,
        widenings,
        accepted,
        earlierWidenings,
      ),
    };
  }
}

import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { z } from "zod";
import type { AgentRunners } from "../agents/agent-runners.js";
import { confirmedHypotheses, type CheckResult, type ConfirmedHypothesis } from "../diagnosis/check.js";
import type { ClusterDiagnosis, QuotaWaitMark } from "../diagnosis/cluster-diagnosis.js";
import type { ContextManifest } from "../diagnosis/context.js";
import { readSealedManifest } from "../diagnosis/diagnosis-service.js";
import type { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { recordNamespace, setLabels, type RepairStage } from "../evals/eval-record.js";
import { draftFiles, draftFixRecord } from "../fixes/fix-draft.js";
import type { BranchGit } from "../git/branch-git.js";
import { threadBranches, threadSource } from "../git/thread-source.js";
import type { Worktrees } from "../git/worktrees.js";
import type { ScratchFolder } from "../host/scratch-folder.js";
import { SetupError } from "../host/setup-error.js";
import { goalName } from "../options/goal-name.js";
import { maximumTries, triesOf, usesFixChanges, type RunOptions } from "../options/run-options.js";
import { readDocument } from "../steps/read-document.js";
import { AttemptDeadline } from "./attempt-deadline.js";
import { AttemptProgress } from "./attempt-progress.js";
import { attemptFolder, tryFolderName, writeArchive, type AttemptDocument, type TryDocument, type TrySummary } from "./attempt-archive.js";
import { checkNarrowly, type AttemptBuild, type CheckRow, type NarrowCheck } from "./attempt-host.js";
import { noPatchReason, type AttemptSummary, type CheckExecution, type ClusterRepair, type EarlierAttempt, type RepairStatus, type RepairUpdate } from "./cluster-repair.js";
import { commitPatch, type Patch } from "./patch.js";
import { guardPatch } from "./patch-guard.js";
import { PlannedAttempt, type JobsOutcome } from "./planned-attempt.js";
import { repairPrompt, type EarlierBrief, type EarlierTry, type RepairBrief } from "./repair-prompt.js";
import { newWork, runRounds, type Bench, type ChangeWork, type RoundRules } from "./develop-review.js";
import { runRecordedJob, type AttemptJobs, type RecordedJob } from "./repair-job.js";
import { repairDocument, writeRepairDocument } from "./repair-report.js";
import { maximumSubtasks } from "./plan-schemas.js";
import { sizedPromptVersion } from "../diagnosis/prompts.js";
import { rulesOfFiles, rulesOfFolders, type ReviewRule } from "./review-rules.js";
import { RepairOutputSchema, repairPromptVersion, validateRepair, type RepairOutput } from "./repair-schemas.js";
import { ReviewOutputSchema, reviewPrompt, reviewPromptVersion, revisionPrompt, validateReview, type ReviewOutput, type ReviewRound } from "./review.js";
import type { AgentChoice, AgentFailure, AgentResult } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { changesOutsideSource, removeWorkspace, stageWorkspace, workspaceIn, WorktreeGuard, type AttemptWorkspace } from "./workspace.js";
import { adapter } from "../adapter.js";
import { compiledFolders } from "../compiled-source.js";

export type RepairDependencies = {
  readonly threadFolder: (threadId: string) => string;
  readonly agents: AgentRunners;
  readonly quota: QuotaWaiter;
  readonly build: AttemptBuild;
  readonly narrowCheck: NarrowCheck;
  /** A scratch folder outside the repository, where an attempt gets its workspace. */
  readonly createScratchFolder: (prefix: string) => ScratchFolder;
  /** The repository's git and worktrees: the thread's source commit, the attempts' worktrees, branches and commits. */
  readonly git: BranchGit;
  readonly worktrees: Worktrees;
  /** The rules that the goals in force have for a reviewer. */
  readonly reviewRules: () => readonly ReviewRule[];
  readonly now: () => Date;
  readonly log: (line: string) => void;
};

export type RepairInput = {
  readonly threadId: string;
  readonly options: RunOptions;
  readonly repair: ClusterRepair;
  readonly diagnosis: ClusterDiagnosis;
  readonly check: CheckResult;
  /** Model time the thread's finished jobs used, in milliseconds. */
  readonly spentMs: number;
  readonly signal?: AbortSignal;
};

export type RepairStep = { readonly update: RepairUpdate; readonly chargedMs: number };

/** How a try ended once its model jobs finished. */
type Ending = {
  readonly patch: Patch | null;
  readonly guard: readonly string[];
  readonly build: AttemptDocument["build"];
  readonly check: { readonly execution: CheckExecution; readonly rows: readonly CheckRow[] } | null;
  readonly stage: RepairStage | null;
  readonly reason: string | null;
};

/** What the jobs of a repair attempt share, with those that finished. */
type RepairJobs = AttemptJobs & { readonly progress: AttemptProgress };

type FinishedJobs = Extract<JobsOutcome, { kind: "finished" }>;

/** How a try's change is reviewed before its build: the rounds, the reviewer and the commit the change is diffed against. */
type ReviewSettings = { readonly rounds: number; readonly choice: AgentChoice; readonly source: string };

/** How a try's rounds end: its build and narrow check judge whatever change the rounds leave. */
const repairRules: Omit<RoundRules, "refusals"> = {
  rounds: Infinity, afterLastRefusal: "one-more-round", failedReview: "pass", failedRound: "give-up", declinedRevision: "pass",
};

/** One try of an attempt: its hypothesis, record, branch, workspace and what its jobs are told. */
type Try = {
  readonly tryNumber: number;
  readonly hypothesis: ConfirmedHypothesis;
  readonly label: string;
  readonly recordId: string;
  readonly branch: string;
  readonly subtaskBranch: (task: number) => string;
  readonly logFile: (suffix: string) => string;
  readonly brief: RepairBrief;
  readonly scratch: ScratchFolder;
  readonly workspace: AttemptWorkspace;
};

/** A try judged and documented, before the attempt is archived. */
type FinishedTry = {
  readonly item: Try;
  readonly finished: FinishedJobs;
  readonly ending: Ending;
  readonly commit: string | null;
  /** The run budget stopped the try before or between its jobs. */
  readonly stoppedByBudget: boolean;
  readonly document: TryDocument;
  /** The draft of a fix change of a passed planned try, by its path in the archive. */
  readonly draft: Readonly<Record<string, string>>;
};

/** Diagnosis's history-less copy of the source the candidate was built from, which the thread's source commit holds. */
function snapshotFolder(threadFolder: string): string {
  return join(threadFolder, "diagnosis", "source");
}

/** The message of an attempt or try commit: what the jobs left in its worktree. */
function attemptMessage(threadId: string, clusterId: string, attempt: number, tryNumber: number | null, recordId: string, summary: string | null): string {
  return `Repair attempt ${attempt}${tryNumber === null ? "" : `, try ${tryNumber},`} of discrepancy ${clusterId}\n\n${summary ?? "The job's changes as it left them."}\n\n`
    + `Workflow-Thread: ${threadId}\nDiscrepancy: ${clusterId}\nRepair-Attempt: ${recordId}\n`;
}

/**
 * The tries of an attempt: round by round one per confirmed hypothesis, `tries` rounds, at most `maximumTries` in all,
 * numbered from 1.
 */
export function tryPlan(hypotheses: readonly ConfirmedHypothesis[], tries: number): { tryNumber: number; hypothesis: ConfirmedHypothesis }[] {
  const plan: { tryNumber: number; hypothesis: ConfirmedHypothesis }[] = [];
  for (let round = 0; round < tries; round++) {
    for (const hypothesis of hypotheses) {
      if (plan.length < maximumTries) plan.push({ tryNumber: plan.length + 1, hypothesis });
    }
  }
  return plan;
}

/** The size the selection compares: changed lines (added plus removed), then files. */
type TrySize = { readonly lines: number; readonly files: number; readonly tryNumber: number };

/** The passed try with the fewest changed lines, then the fewest files, then the lowest number; null when none passed. */
export function selectBest<T extends TrySize>(passed: readonly T[]): T | null {
  return [...passed].sort((left, right) => left.lines - right.lines || left.files - right.files || left.tryNumber - right.tryNumber)[0] ?? null;
}

function selectTry(tries: readonly FinishedTry[]): FinishedTry | null {
  const passed = tries.filter((item) => item.document.outcome === "passed").map((item) => ({
    item, lines: item.ending.patch!.added + item.ending.patch!.removed, files: item.ending.patch!.files.length, tryNumber: item.item.tryNumber,
  }));
  return selectBest(passed)?.item ?? null;
}

/** Waits for every promise and then throws the first failure, so nothing a try started is still running when the attempt ends. */
async function settled<T>(promises: readonly Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(promises);
  const failure = results.find((result) => result.status === "rejected");
  if (failure !== undefined) throw (failure as PromiseRejectedResult).reason;
  return results.map((result) => (result as PromiseFulfilledResult<T>).value);
}

function recordIds(outcome: JobsOutcome): string[] {
  return outcome.kind === "quota" ? [...outcome.records] : outcome.records.map((record) => record.recordId);
}

/** `ids` with those of `more` they lack: an attempt that went on after a usage limit has some of its records listed. */
function joinIds(ids: readonly string[], more: readonly string[]): string[] {
  return [...new Set([...ids, ...more])];
}

const attemptPrefix = "workflow-repair-";
const subtaskPrefix = "workflow-subtask-";

/** Whether a folder is the worktree of a repair job, which a killed run may have left with the job's branch. */
const isJobSource = (folder: string) =>
  basename(folder) === "source" && [attemptPrefix, subtaskPrefix].some((prefix) => basename(dirname(folder)).startsWith(prefix));

/** The records an attempt may hold under its record ID: its own or its plan's, its subtasks', and each try's with its subtasks'. */
function attemptRecordIds(recordId: string): string[] {
  const withTasks = (id: string) => [id, ...Array.from({ length: maximumSubtasks }, (_, index) => `${id}/task-${index + 1}`)];
  return [...withTasks(recordId), ...Array.from({ length: maximumTries }, (_, index) => withTasks(`${recordId}/try-${index + 1}`)).flat()];
}

/**
 * The record ID and number of a cluster's next attempt, after the attempts its records list, and the stored records of
 * attempts they do not list (an interrupted attempt stored some of its jobs' records): an attempt number is taken when
 * any record of it is stored.
 */
async function nextAttemptRecord(store: BaseStore, prefix: string, records: readonly string[]): Promise<{ recordId: string; attempt: number; unlisted: string[] }> {
  const listed = new Set(records.flatMap((id) => {
    const number = id.startsWith(`${prefix}/`) ? /^(\d+)(?:\/|$)/.exec(id.slice(prefix.length + 1)) : null;
    return number === null ? [] : [number[1]!];
  }));
  const unlisted: string[] = [];
  for (let attempt = listed.size + 1; ; attempt++) {
    const recordId = `${prefix}/${attempt}`;
    const ids = attemptRecordIds(recordId);
    const found = await Promise.all(ids.map((id) => store.get(recordNamespace("repair"), id)));
    const stored = ids.filter((_, index) => found[index] !== null);
    if (stored.length === 0) return { recordId, attempt, unlisted };
    unlisted.push(...stored);
  }
}

/**
 * Repair on the real host: each attempt of a confirmed cluster makes its tries side by side, each by one repair job, or
 * with fix changes by a plan and its subtasks, in its own worktree, judged by the patch guard, the build and the narrow
 * check; the attempt passes with its best passed try.
 */
export class RepairService {
  /** Model time the attempts finished in this process charged to each thread, before the graph state has them. */
  private readonly charged = new Map<string, number>();

  constructor(private readonly dependencies: RepairDependencies) {}

  /** A pending repair for every cluster the check confirmed, and the thread's source commit they start from when there is any. */
  prepare(threadId: string, clusters: Readonly<Record<string, ClusterDiagnosis>>, check: CheckResult | null): Record<string, ClusterRepair> {
    const confirmed = Object.values(clusters).filter((cluster) => check?.clusters[cluster.clusterId]?.outcome === "confirmed");
    if (confirmed.length > 0) this.sourceCommit(threadId, confirmed[0]!);
    return Object.fromEntries(confirmed.map((cluster) => [cluster.clusterId, { clusterId: cluster.clusterId, status: "pending", attempt: null, earlier: [], waiting: null, records: [] }]));
  }

  /** The thread's source commit, made from the snapshot the first time it is asked for. */
  private sourceCommit(threadId: string, diagnosis: ClusterDiagnosis): string {
    const threadFolder = this.dependencies.threadFolder(threadId);
    return threadSource(this.dependencies.git, threadId, readSealedManifest(diagnosis).source.commit, snapshotFolder(threadFolder), join(threadFolder, "repair", "source.index"));
  }

  async waitForQuota(marks: readonly QuotaWaitMark[], signal?: AbortSignal): Promise<void> {
    await this.dependencies.quota.wait(marks.map((mark) => mark.processId), signal);
  }

  /** Writes the thread's `repair.json` and returns its path. */
  finish(threadId: string, repairs: Readonly<Record<string, ClusterRepair>>): string {
    const path = join(this.dependencies.threadFolder(threadId), "repair.json");
    writeRepairDocument(path, repairDocument(threadId, repairs));
    return path;
  }

  async repair(input: RepairInput, store: BaseStore): Promise<RepairStep> {
    const { repair, options } = input;
    const clusterId = repair.clusterId;
    const label = `repair ${clusterId}`;
    const settings = options.repair;
    const choice = options.agents.jobs.repair;
    // A thread whose options lack the field was started by another version of the workflow and cannot be repaired.
    if (settings === null || settings === undefined || choice === undefined) throw new SetupError(`${label}: the thread was started without repair settings; start a new thread.`);
    // Each try repairs from one of the cluster's confirmed hypotheses, with that hypothesis's challenge.
    const hypotheses = confirmedHypotheses(input.diagnosis, input.check);
    if (hypotheses.some((item) => item.diagnosis.hypothesis?.output.explanation == null)) throw new Error(`${label}: the cluster has no hypothesis to repair from.`);
    const budgetMs = options.agents.runBudgetMinutes * 60_000;
    const budgetSpent = () => this.spentMs(input.threadId, input.spentMs) >= budgetMs;
    const kept = repair.parked ?? null;
    // An attempt that goes on ends by what its finished jobs gave, also when no further one may start.
    if (budgetSpent() && (kept?.records.length ?? 0) === 0) return this.budgetExhausted(label, clusterId, options.agents.runBudgetMinutes);
    const manifest = readSealedManifest(input.diagnosis);
    const threadFolder = this.dependencies.threadFolder(input.threadId);
    const { recordId, attempt, unlisted } = kept !== null ? { ...kept, unlisted: [] } : await nextAttemptRecord(store, `${input.threadId}/${clusterId}/repair`, repair.records);
    const before = [...repair.records, ...unlisted];
    // One deadline for the attempt: it starts with the first model job and bounds every try, whenever its job got its place.
    const deadline = new AttemptDeadline(settings.deadlineMinutes * 60_000, this.dependencies.now, kept?.usedMs);
    const source = this.sourceCommit(input.threadId, input.diagnosis);
    const progress = await AttemptProgress.from(store, kept);
    const jobs: RepairJobs = {
      runner: this.dependencies.agents(options.agents), store, threadId: input.threadId, clusterId, contextHash: input.diagnosis.contextHash, goal: goalName(options), choice, progress,
      now: this.dependencies.now, budgetSpent, charge: (milliseconds) => this.charge(input.threadId, input.spentMs, milliseconds),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    };
    const planned = usesFixChanges(options);
    // A thread stored before reviews existed has no reviewer and no rounds, and its tries are not reviewed.
    const reviewChoice = options.agents.jobs.review;
    const review: ReviewSettings | null = (settings.reviewRounds ?? 0) > 0 && reviewChoice !== undefined
      ? { rounds: settings.reviewRounds!, choice: reviewChoice, source } : null;
    // A thread stored before attempts had tries repairs from its first confirmed hypothesis alone, as it did.
    const plan = settings.tries === undefined ? tryPlan(hypotheses.slice(0, 1), 1) : tryPlan(hypotheses, triesOf(settings));
    const several = plan.length > 1;
    // The earlier attempts are read before any workspace exists, so a lost archive leaves nothing behind.
    const earlier = (repair.earlier ?? []).map(earlierBrief);
    const tries: Try[] = [];
    let failing = false;
    try {
      for (const { tryNumber, hypothesis } of plan) {
        const brief = this.brief(input, hypothesis.diagnosis, manifest, earlier);
        const scratch = this.dependencies.createScratchFolder(attemptPrefix);
        const name = several ? `-try-${tryNumber}` : "";
        tries.push({
          tryNumber, hypothesis, scratch, workspace: workspaceIn(scratch, clusterId), label: several ? `${label} try ${tryNumber}` : label,
          // An attempt of one try keeps the attempt's own record and branch.
          recordId: several ? `${recordId}/try-${tryNumber}` : recordId,
          branch: several ? threadBranches.attemptTry(input.threadId, clusterId, attempt, tryNumber) : threadBranches.attempt(input.threadId, clusterId, attempt),
          subtaskBranch: (task) => (several ? threadBranches.trySubtask(input.threadId, clusterId, attempt, tryNumber, task) : threadBranches.subtask(input.threadId, clusterId, attempt, task)),
          logFile: (suffix) => join(threadFolder, "repair", "logs", `${clusterId}-repair-${attempt}${name}${suffix}.jsonl`),
          brief,
        });
      }
      this.dependencies.log(`${label}: running ${several ? `${plan.length} tries side by side (hypotheses ${plan.map((item) => item.hypothesis.variant).join(", ")}), each ` : ""}`
        + `${planned ? "a plan and its subtasks " : ""}on ${choice.provider} (${choice.model ?? "default model"}, effort ${choice.effort}), deadline ${settings.deadlineMinutes} min.`);
      if (kept !== null) this.dependencies.log(`${label}: attempt ${attempt} goes on after a usage limit; ${kept.records.length} of its jobs finished before it.`);
      // Each try goes on to its commit, guard, build and narrow check as soon as its own jobs end; a usage limit anywhere stops the tries not yet judged.
      let usageLimit = false;
      const runs = await settled(tries.map(async (item) => {
        const outcome = await this.runJobs(item, jobs, manifest, input.diagnosis.contextFolder, source, deadline, planned, review);
        if (outcome.kind === "quota") {
          usageLimit = true;
          return { outcome, judged: null };
        }
        if (usageLimit) return { outcome, judged: null };
        return { outcome, judged: await this.finishTry(input, item, outcome, manifest, attempt, source, deadline, several) };
      }));
      const outcomes = runs.map((run) => run.outcome);
      const parked = outcomes.find((outcome) => outcome.kind === "quota");
      if (parked !== undefined && parked.kind === "quota") {
        // A usage limit in any try parks the whole attempt, which goes on from the jobs that finished; those are charged.
        for (const { recordId: id, branch } of tries) {
          const change = progress.change(id);
          if (change?.commit != null) this.dependencies.worktrees.point(branch, change.commit);
        }
        this.dependencies.log(`${label}: ${parked.failure.kind}: ${parked.failure.message}`);
        const waiting: QuotaWaitMark = { job: "repair", provider: choice.provider, since: this.dependencies.now().toISOString(), processId: this.dependencies.quota.processId, message: parked.failure.message };
        return {
          update: { clusterId, waiting, parked: progress.parked({ attempt, recordId }, (time) => deadline.usedUntil(time)), records: joinIds(before, outcomes.flatMap(recordIds)) },
          chargedMs: progress.chargedMs,
        };
      }
      if (outcomes.every((outcome) => outcome.kind === "not-started" && outcome.records.length === 0)) return this.budgetExhausted(label, clusterId, options.agents.runBudgetMinutes);
      if (outcomes.some((outcome) => outcome.kind === "finished" && outcome.failure === null)) this.dependencies.quota.reset();
      const judged = runs.map((run) => run.judged!);
      return await this.conclude(input, store, judged, { attempt, label, folder: attemptFolder(threadFolder, clusterId, attempt), before, several, chargedMs: progress.chargedMs });
    } catch (error) {
      failing = true;
      throw error;
    } finally {
      const leftovers: unknown[] = [];
      for (const item of tries) {
        try {
          removeWorkspace(this.dependencies.worktrees, item.workspace, item.scratch, item.label, this.dependencies.log, failing);
        } catch (error) {
          leftovers.push(error);
        }
      }
      if (leftovers.length > 0) throw leftovers[0];
    }
  }

  /** What a try's jobs are told: its hypothesis and challenge, the check's observations of their predictions, and the cluster's earlier attempts. */
  private brief(input: RepairInput, diagnosis: ClusterDiagnosis, manifest: ContextManifest, earlier: readonly EarlierBrief[]): RepairBrief {
    const predicted = new Set([...(diagnosis.hypothesis?.output.explanation?.predictions ?? []), ...(diagnosis.challenge?.output.alternative?.predictions ?? [])]
      .map((prediction) => `${prediction.case}/${prediction.capture}`));
    return {
      manifest, hypothesis: diagnosis.hypothesis!.output.explanation!, challenge: diagnosis.challenge?.output ?? null,
      observations: input.check.observations.filter((item) => predicted.has(`${item.case}/${item.capture}`)),
      earlier,
    };
  }

  /** A try's model jobs: one repair job, or with fix changes a plan and its subtasks, in the try's own worktree. */
  private runJobs(item: Try, jobs: RepairJobs, manifest: ContextManifest, contextFolder: string, source: string, deadline: AttemptDeadline, planned: boolean,
    review: ReviewSettings | null): Promise<JobsOutcome> {
    const { worktrees } = this.dependencies;
    const checkout = (folder: string, branch: string) => {
      worktrees.removeLeft(branch, isJobSource);
      worktrees.add(folder, branch, source);
    };
    if (planned) {
      return new PlannedAttempt({
        label: item.label, jobs, recordId: item.recordId, brief: item.brief, manifest, workspace: item.workspace, contextFolder, checkout, logFile: item.logFile, deadline,
        git: { worktrees, source, branch: item.branch, subtaskBranch: item.subtaskBranch },
        createScratchFolder: this.dependencies.createScratchFolder, log: this.dependencies.log,
      }).run();
    }
    return this.singleJob(item.label, jobs, item.recordId, item.brief, item.workspace, contextFolder, (folder) => checkout(folder, item.branch),
      item.logFile, deadline, new WorktreeGuard(worktrees), review);
  }

  /** A try once its jobs ended without a usage limit: its commit, judged by the guard, the build and the narrow check, and its document. */
  private async finishTry(input: RepairInput, item: Try, outcome: Exclude<JobsOutcome, { kind: "quota" }>, manifest: ContextManifest, attempt: number,
    source: string, deadline: AttemptDeadline, several: boolean): Promise<FinishedTry> {
    const { clusterId } = input.repair;
    const budgetMinutes = input.options.agents.runBudgetMinutes;
    const diagnosis = item.hypothesis.diagnosis;
    if (outcome.kind === "not-started" && outcome.records.length === 0) {
      // The budget was spent before the try's first job could start, while another try's jobs ran.
      const finished: FinishedJobs = { kind: "finished", answer: null, failure: null, records: [], started: this.dependencies.now(), planned: null, rejection: null };
      const ending: Ending = {
        patch: null, guard: [], build: null, check: null, stage: "model", reason: `the run budget of ${budgetMinutes} min was spent before the try's first job could start`,
      };
      return { item, finished, ending, commit: null, stoppedByBudget: true, document: this.document(input, diagnosis, manifest, attempt, item, finished, ending, null), draft: {} };
    }
    // A budget that stopped the try after some of its jobs finished: those jobs are archived like any rejected try.
    const stoppedByBudget = outcome.kind === "not-started";
    const finished: FinishedJobs = outcome.kind === "finished" ? outcome : {
      kind: "finished", answer: null, failure: null, records: outcome.records, started: outcome.started ?? this.dependencies.now(), planned: outcome.planned,
      rejection: { stage: "model", reason: `the run budget of ${budgetMinutes} min was spent after ${outcome.records.length} of the attempt's jobs finished, before the next could start` },
    };
    // Whatever the jobs left in the worktree is the try's commit, also when a job failed: the branch keeps it.
    const commit = existsSync(item.workspace.source)
      ? this.dependencies.worktrees.commitAll(item.workspace.source,
        attemptMessage(input.threadId, clusterId, attempt, several ? item.tryNumber : null, item.recordId, finished.answer?.summary ?? null))
      : null;
    const ending = await this.judge(item.label, { ...input, diagnosis }, item.workspace, finished, deadline.at, source, commit);
    const document = this.document(input, diagnosis, manifest, attempt, item, finished, ending, commit);
    const draft = finished.planned !== null && document.outcome === "passed"
      ? draftFiles(draftFixRecord({
        threadId: input.threadId, manifest, diagnosis, check: input.check, observations: item.brief.observations, planned: finished.planned,
        patch: ending.patch!, narrowCheck: ending.check!.execution,
      }))
      : {};
    return { item, finished, ending, commit, stoppedByBudget, document, draft };
  }

  /** Selects the best passed try, archives the attempt with every try, labels each try's records and makes the cluster's update. */
  private async conclude(input: RepairInput, store: BaseStore, tries: readonly FinishedTry[],
    attempt: { readonly attempt: number; readonly label: string; readonly folder: string; readonly before: readonly string[]; readonly several: boolean; readonly chargedMs: number }): Promise<RepairStep> {
    const { clusterId } = input.repair;
    const selected = selectTry(tries);
    const failed = tries.filter((item) => item.finished.failure !== null && item.finished.failure.kind !== "timeout");
    // The budget ends the cluster only when it stopped every try; a try that ran to its end decides the attempt otherwise.
    const ran = tries.filter((item) => !item.stoppedByBudget);
    const status: RepairStatus = selected !== null ? "passed" : failed.length > 0 ? "failed" : ran.length === 0 ? "budget_exhausted" : "rejected";
    // A rejected attempt is shown by the try that explains its status, an execution failure before any other rejection.
    const lost = tries.find((item) => item.ending.check !== null && (item.ending.check.execution.status === 2 || !item.ending.check.execution.coverageValid));
    const top = selected ?? (status === "failed" ? failed[0] : undefined) ?? lost ?? ran[0] ?? tries[0]!;
    const stage = selected === null ? top.ending.stage : null;
    const reason = selected !== null ? null
      : attempt.several ? tries.map((item) => `try ${item.item.tryNumber} (hypothesis ${item.item.hypothesis.variant}) at ${item.ending.stage}: ${item.ending.reason}`).join("; ")
        : top.ending.reason;
    const summaries: TrySummary[] = tries.map((item) => ({
      try: item.item.tryNumber, hypothesis: item.item.hypothesis.variant, hypothesisRecord: item.document.hypothesisRecord, recordId: item.item.recordId,
      branch: item.item.branch, commit: item.commit, folder: tryFolderName(item.item.tryNumber), outcome: item.document.outcome, stage: item.ending.stage,
      reason: item.ending.reason, selected: item === selected,
      patch: item.ending.patch === null ? null : { files: item.ending.patch.files.length, added: item.ending.patch.added, removed: item.ending.patch.removed },
      check: item.ending.check?.execution ?? null,
    }));
    const { try: _try, hypothesis: _hypothesis, ...own } = top.document;
    const document: AttemptDocument = { ...own, outcome: selected === null ? "rejected" : "passed", stage, reason, tries: summaries, selectedTry: selected?.item.tryNumber ?? null };
    const archived = (item: FinishedTry) => ({
      patchText: item.ending.patch?.text ?? "", layout: item.ending.patch === null ? null : item.item.workspace.patch,
      buildLog: item.ending.build === null ? null : item.item.workspace.buildLog,
    });
    writeArchive({
      folder: attempt.folder, document, ...archived(top), extra: selected === null ? {} : selected.draft,
      tries: tries.map((item) => ({ document: item.document, ...archived(item) })),
    });
    for (const item of tries) {
      const labels = { repair: { outcome: item.document.outcome, stage: item.ending.stage, reason: item.ending.reason, labelledUtc: this.dependencies.now().toISOString() } };
      for (const record of item.finished.records) await setLabels(store, record, labels);
    }
    if (attempt.several) {
      for (const item of summaries) {
        this.dependencies.log(`${attempt.label}: try ${item.try} (hypothesis ${item.hypothesis}) ${item.outcome}${item.stage === null ? "" : ` at ${item.stage}: ${item.reason}`}`
          + `${item.patch === null ? "" : `, ${item.patch.added + item.patch.removed} lines in ${item.patch.files} files`}${item.selected ? ", selected" : ""}.`);
      }
    }
    this.dependencies.log(`${attempt.label}: ${document.outcome}${stage === null ? "" : ` at ${stage}: ${reason}`}`
      + `${selected === null || !attempt.several ? "" : ` with try ${selected.item.tryNumber}`}; ${attempt.folder}`);
    const summary: AttemptSummary = {
      attempt: attempt.attempt, recordId: top.item.recordId, folder: attempt.folder, outcome: document.outcome, stage, reason, check: top.ending.check?.execution ?? null,
      branch: top.item.branch, commit: top.commit, ...(attempt.several ? { tries: summaries } : {}),
    };
    const records = tries.flatMap((item) => item.finished.records);
    return {
      update: { clusterId, status, attempt: summary, parked: null, records: joinIds(attempt.before, records.map((record) => record.recordId)) },
      chargedMs: attempt.chargedMs,
    };
  }

  /**
   * The change of a try in a thread without fix changes, in the try's writable worktree: the repair job, then up to
   * `review.rounds` reviews before the build, each answered by a revision when it asks for one. A review that fails, or
   * that the deadline or budget does not let start, leaves the change as it is, since the build and the narrow check still
   * judge it. A revision that fails fails the try. What the last developer's job left is kept, so that a try stopped by a
   * usage limit goes on from it.
   */
  private async singleJob(label: string, jobs: RepairJobs, recordId: string, brief: RepairBrief, workspace: AttemptWorkspace,
    contextFolder: string, checkout: (folder: string) => void, logFiles: (suffix: string) => string, deadline: AttemptDeadline, guard: WorktreeGuard,
    review: ReviewSettings | null): Promise<JobsOutcome> {
    const paths = { sourceFolder: workspace.source, contextFolder: workspace.context };
    const shared = {
      images: brief.manifest.members.flatMap((member) => [join(workspace.context, member.canonicalCrop), join(workspace.context, member.candidateCrop)]),
      expired: () => deadline.passed, outside: () => changesOutsideSource(workspace, contextFolder, guard),
    };
    // The attempt's deadline starts with its first model job, so a job may not run past it.
    const timeoutMinutes = () => Math.max(deadline.minutesLeft(), 1 / 60);
    const records: EvalRecord[] = [];
    let answer: RepairOutput | null = null;
    let failure: AgentFailure | null = null;
    /** Takes a job's record: its answer, its failure, or null for one that did not start or that a usage limit stopped. */
    const ended = <T>(ran: RecordedJob<T> | null): AgentResult<T> | null => {
      if (ran === null) return null;
      records.push(ran.record);
      if (ran.result.ok) return ran.result;
      failure = ran.result.failure;
      return failure.kind === "quota_exhausted" ? null : ran.result;
    };
    const { progress } = jobs;
    const { worktrees } = this.dependencies;
    const stage = () => {
      stageWorkspace(workspace, contextFolder, (folder) => {
        checkout(folder);
        guard.record(folder);
      });
    };
    const kept = progress.change(recordId);
    if (kept?.commit != null) {
      stage();
      worktrees.restore(workspace.source, kept.commit);
    }
    const rules = review === null ? [] : this.dependencies.reviewRules();
    const forAuthor = rulesOfFolders(rules, compiledFolders.map((folder) => `${folder}/`));
    const rounds = ({ reviews }: ChangeWork): ReviewRound[] => reviews.map((item, index) => ({ round: index + 1, review: item }));
    const bench: Bench<ChangeWork> = {
      develop: async (work) => {
        const { rounds: round } = work;
        const earlier = rounds(work);
        const result = ended(await runRecordedJob<RepairOutput>(jobs, {
          ...shared, timeoutMinutes, label: round === 0 ? label : `${label} revision ${round}`, recordId: round === 0 ? recordId : `${recordId}/revision-${round}`,
          promptVersion: sizedPromptVersion(repairPromptVersion, brief.manifest),
          prompt: round === 0 ? repairPrompt(brief, paths, forAuthor) : revisionPrompt(brief, paths, earlier.at(-1)!, earlier.slice(0, -1), forAuthor),
          schema: RepairOutputSchema, validate: validateRepair, workspace: { folder: workspace.source, readOnly: [workspace.context], writable: true },
          logFile: logFiles(round === 0 ? "" : `-revision-${round}`),
          stage: () => {
            if (round === 0) stage();
            deadline.start();
          },
        }));
        if (result === null) return { kind: "held" };
        progress.keep(recordId, { start: worktrees.head(workspace.source), commit: worktrees.snapshot(workspace.source, `What ${label} left after round ${round + 1}\n`) });
        if (!result.ok) return { kind: "failed", work, reason: result.failure.message };
        const { output } = result;
        const made = output.outcome === "patched";
        if (answer === null) answer = output;
        else {
          if (!made) this.dependencies.log(`${label}: revision ${round} made no patch (${output.reason.slice(0, 200)}); the change goes to the build as it was.`);
          // The answer names every file the change touches against the try's source, whatever the revision listed.
          answer = { ...(made ? output : answer), files: worktrees.stagedNames(workspace.source, review!.source) };
        }
        // Whether the source changed is the patch guard's to say, after the last round.
        return { kind: "answered", work, answer: { made, moved: true, changed: true, reason: output.reason, summary: output.summary } };
      },
      review: async (work) => {
        const { rounds: round } = work;
        const diff = worktrees.stagedDiff(workspace.source, review!.source);
        const touched = rulesOfFiles(rules, worktrees.stagedNames(workspace.source, review!.source));
        const ran = await runRecordedJob<ReviewOutput>(jobs, {
          ...shared, timeoutMinutes, kind: "review", choice: review!.choice, label: `${label} review ${round}`, recordId: `${recordId}/review-${round}`,
          promptVersion: sizedPromptVersion(reviewPromptVersion, brief.manifest), prompt: reviewPrompt(brief, paths, diff, round, review!.rounds, rounds(work), touched),
          schema: ReviewOutputSchema, validate: validateReview, workspace: { folder: workspace.source, readOnly: [workspace.context] },
          logFile: logFiles(`-review-${round}`), stage: () => deadline.start(),
        });
        const result = ended(ran);
        if (result === null) return { kind: "held" };
        if (!result.ok) {
          failure = null;
          this.dependencies.log(`${label}: review ${round} failed (${result.failure.kind}); the change goes to the build as it is.`);
          return { kind: "failed", work, reason: result.failure.message };
        }
        const { output } = result;
        this.dependencies.log(`${label}: review ${round} of ${review!.rounds}: ${output.verdict}${output.verdict === "revise" ? ` (${output.findings.length} findings)` : ""}.`);
        return { kind: "answered", work, answer: output };
      },
    };
    await runRounds(bench, { ...repairRules, refusals: review?.rounds ?? 0 }, newWork);
    if (records.length === 0) {
      // The deadline, not the budget, stopped a job that waited for its place while a sibling try used the time.
      if (!jobs.budgetSpent() && deadline.passed) {
        return {
          kind: "finished", answer: null, failure: null, records: [], started: jobs.now(), planned: null,
          rejection: { stage: "deadline", reason: "the attempt's deadline passed before the try's job could start" },
        };
      }
      return { kind: "not-started", records: [], started: null, planned: null };
    }
    const stopped = failure as AgentFailure | null;
    if (stopped?.kind === "quota_exhausted") {
      return { kind: "quota", failure: stopped, records: records.map((item) => item.recordId) };
    }
    return { kind: "finished", answer: stopped === null ? answer : null, failure: stopped, rejection: null, records, started: new Date(records[0]!.startedUtc), planned: null };
  }

  /** `attempt.json` of a finished try; a try whose job never started names the agent its jobs would have had. */
  private document(input: RepairInput, diagnosis: ClusterDiagnosis, manifest: ContextManifest, attempt: number, item: Try, outcome: FinishedJobs, ending: Ending,
    commit: string | null): TryDocument {
    const choice = input.options.agents.jobs.repair!;
    return {
      schemaVersion: 1, threadId: input.threadId, clusterId: input.repair.clusterId, attempt, recordId: item.recordId, contextHash: diagnosis.contextHash, branch: item.branch, commit,
      snapshotIdentity: manifest.source.identity, hypothesisRecord: diagnosis.hypothesis!.recordId,
      agent: outcome.records[0]?.agent ?? { provider: choice.provider, model: choice.model, effort: choice.effort },
      answer: outcome.answer, failure: outcome.failure,
      patch: ending.patch === null ? null : { files: ending.patch.files, added: ending.patch.added, removed: ending.patch.removed },
      guard: ending.guard, build: ending.build, check: ending.check === null ? null : { ...ending.check.execution, rows: ending.check.rows },
      outcome: ending.stage === null ? "passed" : "rejected", stage: ending.stage, reason: ending.reason,
      startedUtc: outcome.started.toISOString(), finishedUtc: this.dependencies.now().toISOString(),
      ...(outcome.planned === null ? {} : { planned: outcome.planned }),
      try: item.tryNumber, hypothesis: item.hypothesis.variant,
    };
  }

  /** The guard, the build and the narrow check of a try whose model jobs finished, each only when the step before passed. */
  private async judge(label: string, input: RepairInput, workspace: AttemptWorkspace, jobs: FinishedJobs, deadline: number, source: string, commit: string | null): Promise<Ending> {
    const { answer, failure } = jobs;
    const patch = commitPatch(this.dependencies.worktrees, source, commit, workspace.patch);
    const rejected = (stage: RepairStage, reason: string, rest: Partial<Ending> = {}): Ending => ({ patch, guard: [], build: null, check: null, ...rest, stage, reason });
    if (failure !== null) return rejected(failure.kind === "timeout" ? "deadline" : "model", `${failure.kind}: ${failure.message}`);
    if (jobs.rejection !== null) return rejected(jobs.rejection.stage, jobs.rejection.reason);
    if (answer === null) throw new Error(`${label}: a finished job without a failure has an answer.`);
    if (answer.outcome === "no_patch") return rejected("model", noPatchReason(answer.reason));
    const guard = guardPatch(patch, answer.files);
    if (guard.length > 0) return rejected("patch", guard.join("; "), { guard });
    const remaining = deadline - this.dependencies.now().getTime();
    if (remaining <= 0) return rejected("deadline", "the deadline passed before the build could start");
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), remaining);
    const signal = input.signal === undefined ? stop.signal : AbortSignal.any([input.signal, stop.signal]);
    const buildStarted = this.dependencies.now().getTime();
    let status: number;
    try {
      this.dependencies.log(`${label}: building ${patch.files.length} changed files (${patch.added} lines added, ${patch.removed} removed).`);
      status = await this.dependencies.build({ label: `${label} build`, source: workspace.source, output: workspace.build, log: workspace.buildLog, signal });
    } catch (error) {
      // Only the deadline's own stop rejects the attempt; a stopped run, or any other failure, stays a failure of the run.
      if (input.signal?.aborted === true || !stop.signal.aborted) throw error;
      return rejected("deadline", "the build was still running at the deadline and was stopped",
        { build: { status: -1, durationMs: this.dependencies.now().getTime() - buildStarted, log: logName(workspace) } });
    } finally {
      clearTimeout(timer);
    }
    const build = { status, durationMs: this.dependencies.now().getTime() - buildStarted, log: logName(workspace) };
    if (status === 1) return rejected("build", "the patched source does not build; see build.log", { build });
    if (status !== 0) throw new SetupError(`${label}: the build script exited with ${status} (see its output above).`);
    const manifest = readSealedManifest(input.diagnosis);
    const judged = await checkNarrowly(this.dependencies.narrowCheck, {
      label: `${label} check`, cases: manifest.cluster.cases, captures: manifest.cluster.captures,
      candidateExecutable: join(workspace.build, "bin", adapter.executable), options: input.options, ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    const check = { execution: judged.execution, rows: judged.rows };
    return judged.rejection === null ? { patch, guard: [], build, check, stage: null, reason: null } : rejected("check", judged.rejection, { build, check });
  }

  private spentMs(threadId: string, stateMs: number): number {
    return Math.max(stateMs, this.charged.get(threadId) ?? 0);
  }

  private charge(threadId: string, stateMs: number, milliseconds: number): void {
    this.charged.set(threadId, this.spentMs(threadId, stateMs) + milliseconds);
  }

  /** The cluster out of budget before an attempt's first job could start. */
  private budgetExhausted(label: string, clusterId: string, budgetMinutes: number): RepairStep {
    this.dependencies.log(`${label}: the run budget of ${budgetMinutes} min is spent; not started.`);
    return { update: { clusterId, status: "budget_exhausted" }, chargedMs: 0 };
  }
}

/** The patch an archived attempt made, empty when it made none; an archive always holds the file, so a missing one is a lost archive. */
function patchText(archive: string): string {
  const path = join(archive, "patch.diff");
  if (!existsSync(path)) throw new SetupError(`The archive of an earlier attempt lost its patch: ${path} does not exist; restore ${archive} or start a new thread.`);
  return readFileSync(path, "utf8");
}

/** An earlier attempt as a next attempt's jobs are told about it, with every try and its patch when it made several. */
function earlierBrief(item: EarlierAttempt): EarlierBrief {
  const tries = earlierTries(item.archive);
  return {
    attempt: item.attempt, rejectedBy: item.rejectedBy, stage: item.stage, reason: item.reason, patch: patchText(item.archive),
    ...(tries === null ? {} : { tries }),
  };
}

/** What a next attempt reads of an earlier attempt's tries. */
const ArchivedTriesSchema = z.object({
  tries: z.array(z.object({
    try: z.number().int().positive(), hypothesis: z.number().int().positive(), outcome: z.enum(["passed", "rejected"]),
    stage: z.string().nullable(), reason: z.string().nullable(), selected: z.boolean(), folder: z.string(),
  })).optional(),
});

/** Every try of an earlier attempt with its patch, or null for an attempt of one try or an archive written before attempts had tries. */
function earlierTries(archive: string): EarlierTry[] | null {
  const document = readDocument(join(archive, "attempt.json"), ArchivedTriesSchema);
  if (document.tries === undefined || document.tries.length < 2) return null;
  return document.tries.map((item) => ({
    try: item.try, hypothesis: item.hypothesis, outcome: item.outcome, stage: item.stage, reason: item.reason, selected: item.selected,
    patch: patchText(join(archive, item.folder)),
  }));
}

/** The build log's name in the archive, or null when the build wrote none. */
function logName(workspace: AttemptWorkspace): string | null {
  return existsSync(workspace.buildLog) ? "build.log" : null;
}

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { planCases, type PlannedCase } from "../cases/case-plan.js";
import { SetupError } from "../host/setup-error.js";
import { isAncestor, isExpected, NotMerged, StillWaiting, type MergeDependencies } from "../publication/merge-once-passed.js";
import type { PullRequest, PullRequestHost } from "../publication/pull-request-host.js";
import { abilityOutcomes, notDue, readAbilities, readGap, recordAbility, type Ability, type Gap, type Revision } from "./ability-history.js";
import {
  abilityDevPrompt, abilityPlanPrompt, AbilityChangeSchema, abilityPromptVersion, AbilityPlanSchema, abilityReviewPrompt, readTrial, validateAbilityChange, validateAbilityPlan,
  type AbilityChange, type AbilityPlan, type Trial,
} from "./ability-prompts.js";
import { abilityBranch, commitAbility, commitRevision, openAbility, pushRevision, type AbilityEvidence } from "./ability-publication.js";
import { objectionTo, unpushed, type Objection } from "./ability-revision.js";
import { countedItems, judgeTrial, writeTrialCases, type TrialResult } from "./ability-trial.js";
import { readRepairs, recordRepair } from "./failure.js";
import { inTree } from "./self-checks.js";
import type { Feedback } from "./self-prompts.js";
import { settleProposals, waitForOthers } from "./self-publication.js";
import { abilityRecord, specsIn, treeWithOpen } from "./self-record.js";
import { recordName } from "./self-specs.js";
import { roles, waitingMilliseconds, type CheckoutDependencies, type RepairResult } from "./self-repair.js";
import { isContract, newHostedTest } from "./self-scope.js";
import { readTools, recordTool } from "./tool-history.js";
import { Ended, SelfWork, textOf, workBranch, type SelfWorkDependencies } from "./self-work.js";

const maximumRounds = 6;
/** How often window tests that fail on this machine send a change back. After that CI, whose screen nobody uses, has to settle it. */
const maximumWindowFailures = 2;
/** How many characters of what is still open a revision keeps for the next one. */
const keptOpen = 4_000;

/** A run of a changed capture tool on both real apps, on the desktop lane. */
export type TrialRun = (request: { readonly loopId: string; /** The source tree that holds the built tool. */ readonly tree: string; readonly caseFile: string; readonly caseName: string }) => Promise<{ readonly status: 0 | 1 | 2; readonly runFolder: string } | { /** What the tool did instead of a finished run. */ readonly problem: string; readonly isLate?: boolean }>;

/** What the changed program in `tree` counts as covered by the run of a trial, or why it could not count. */
export type TrialCount = (request: { readonly tree: string; readonly caseFile: string; readonly caseName: string; readonly runFolder: string }) => Promise<{ readonly covered: readonly string[] } | { readonly problem: string }>;

/** A run of the window tests in `classes`, built from the source tree, on the desktop lane: null or what failed. An error is the machine's, not theirs. */
export type WindowTestRun = (request: { readonly loopId: string; readonly tree: string; /** For its logs and results. */ readonly folder: string; readonly classes: readonly string[] }) => Promise<{ readonly problem: string | null; /** The names of the tests that failed; without them the tests did not build or took too long. */ readonly failed?: readonly string[]; readonly isLate?: boolean }>;

export type AbilityDependencies = SelfWorkDependencies & MergeDependencies & CheckoutDependencies & {
  /** `out/self/`. */
  readonly selfFolder: string;
  readonly newAbilityId: () => string;
  readonly threadFolder: (threadId: string) => string;
  /** The case file whose characters a trial may open. */
  readonly caseFile: string;
  /** What the jobs may read of the loop and its thread, and the loop's record. */
  readonly runFiles: (loopId: string) => { readonly folders: readonly string[]; readonly loopJson: string | null };
  readonly runTrial: TrialRun;
  readonly countTrial: TrialCount;
  /** Whether the daily limits of its tries and revisions apply now. */
  readonly isLimited: () => boolean;
  readonly runWindowTests: WindowTestRun;
};

/** The loop, between two of its threads, or with nothing else left to do (`isIdle`). */
export type AbilityRequest = {
  readonly loopId: string;
  /** The thread that ended last. */
  readonly thread: string;
  readonly isIdle: boolean;
  /**
   * `beside`: a thread runs meanwhile, so the checkout stays as it is, and a merged or newer program is left for later.
   * `takeIn`: only that is done, since the rest is done beside the threads, perhaps just now.
   */
  readonly only?: "beside" | "takeIn";
  /**
   * An earlier loop ran the thread. What it counts as out of reach may be in reach of the program that runs now, so no new
   * ability starts from it; open proposals are worked on.
   */
  readonly isEarlier?: boolean;
};

/** Why the loop should let its supervisor look at its abilities before the next thread, or null; with `isBeside`, while a thread runs. Without the last thread's folder it looks for no new ability. */
export function abilityWork(host: Pick<PullRequestHost, "list" | "remarks" | "gate" | "failures">, selfFolder: string, threadFolder: string | null, thread: string, now: Date, isLimited: () => boolean, isBeside = false): string | null {
  const holding = [...readRepairs(selfFolder), ...readAbilities(selfFolder)].filter((item) => item.outcome === "proposed");
  // An open tool holds up nothing; it is only looked at for its end.
  const proposed = [...holding, ...readTools(selfFolder).filter((item) => item.outcome === "proposed")];
  if (proposed.length > 0) {
    const pulls = host.list();
    // Its program is taken in between two threads.
    if (isBeside && proposed.some((item) => pulls.some((pull) => pull.url === item.pullRequest && pull.state === "MERGED"))) return null;
    const open = new Map(pulls.filter((item) => item.state === "OPEN").map((item) => [item.url, item]));
    const settled = proposed.find((item) => !open.has(item.pullRequest ?? ""));
    if (settled !== undefined) return `the proposal ${settled.pullRequest} was merged or closed`;
    for (const ability of readAbilities(selfFolder).filter((item) => item.outcome === "proposed")) {
      const objection = objectionTo(host, ability, open.get(ability.pullRequest!)!, now, isLimited);
      if (objection !== null) return `the proposal ${ability.pullRequest} needs a revision for ${objection.what}`;
    }
    if (holding.length > 0) return null;
  }
  const waiting = readAbilities(selfFolder).find((item) => item.outcome === "waiting");
  if (waiting !== undefined) return `the ability ${waiting.abilityId} still has to be opened as a pull request`;
  const gap = threadFolder === null ? null : readGap(threadFolder, thread);
  return gap === null || notDue(readAbilities(selfFolder), gap, now, false, isLimited) !== null ? null : `${gap.items.length} items that its goal counts are out of its cases' reach`;
}

const contractsGenerator = ["contracts/scripts/generate.mjs"];
const captureTool = ["build", "parity/src/Parity.Capture/Parity.Capture.csproj", "-c", "Release", "-p:UseSharedCompilation=false"];

/** One ability: planned from the gap, written, reviewed, checked and tried in the real app. */
class AbilityWork {
  private readonly folder: string;
  private readonly work: SelfWork;
  private readonly readable: readonly string[];
  private readonly cases: readonly PlannedCase[];
  private differing: readonly string[] = [];
  private counted: readonly string[] = [];
  private ranWindowTests = false;
  private failedWindowTests: readonly string[] = [];
  private windowFailures = 0;

  constructor(private readonly dependencies: AbilityDependencies, private readonly id: string, private readonly base: string, private readonly loopId: string, private readonly gap: Gap | null, folder = join(dependencies.selfFolder, id)) {
    this.folder = folder;
    const { folders, loopJson } = dependencies.runFiles(loopId);
    this.readable = folders;
    this.cases = planCases(dependencies.caseFile, [], []).cases;
    this.work = new SelfWork(dependencies, {
      id, base, folder: this.folder, subject: "ability", promptVersion: abilityPromptVersion, readable: folders,
      context: { ...(gap === null ? {} : { "coverage.json": textOf(gap.path)! }), ...(loopJson === null ? {} : { "loop.json": loopJson }) },
    });
  }

  async plan(base: string, earlier: readonly Ability[]): Promise<AbilityPlan> {
    const plan = await this.work.answer<AbilityPlan>({
      kind: "self-plan", source: { commit: base, branch: null }, schema: AbilityPlanSchema, validate: (plan) => validateAbilityPlan(plan, this.gap?.items ?? [], this.dependencies.names),
      prompt: (paths) => abilityPlanPrompt(paths, this.readable, earlier),
    });
    if (plan.outcome !== "build") throw new Ended(plan.outcome === "stuck" ? "gave_up" : plan.outcome, `${plan.gap} ${plan.reason}`);
    return plan;
  }

  /** Builds the ability, or revises the change `from` for what speaks against it. */
  async build(plan: AbilityPlan, from: { readonly tip: string; readonly left: { readonly tip: string; readonly why: string } | null; readonly objection: string; readonly trial: string; readonly leftOpen: (feedback: Feedback, last: AbilityChange | null) => void } | null = null) {
    const names = this.cases.map((item) => item.name);
    const specs = { name: recordName("ability", this.id, plan.title), isRequired: true };
    const { output, ...made } = await this.work.change<AbilityChange>({
      reach: "ability", schema: AbilityChangeSchema, validate: (change) => validateAbilityChange(change, names), rounds: maximumRounds, specs,
      ...(from === null ? {} : { leftOpen: from.leftOpen, from: { tip: from.tip, ...(from.left === null ? {} : { left: from.left }), feedback: { source: "its open pull request", text: from.objection } } }),
      dev: (paths, feedback, { size, last, goalRules }) => abilityDevPrompt(paths, this.readable, plan, names, feedback, { size, trial: last?.trial ?? from?.trial ?? null, isRevision: from !== null, specs, goalRules }),
      review: (paths, diff, earlier, change, since, goalRules) => abilityReviewPrompt(paths, this.readable, plan, diff, change.trial, specs, earlier, goalRules, from === null ? null : { objection: from.objection, since: since ?? "" }),
      complete: async (tip, patch, round) => (patch.files.some((file) => isContract(file.path)) ? await this.generate(tip, round) : { tip }),
      prove: (tip, change, round) => this.prove(tip, readTrial(change.trial, names) as Trial, round, plan.items),
    });
    return { ...made, trial: JSON.stringify(JSON.parse(output.trial), null, 2), differing: this.differing, counted: this.counted, ranWindowTests: this.ranWindowTests, failedWindowTests: this.failedWindowTests };
  }

  private tree<T>(name: string, commit: string, use: (folder: string) => Promise<T>): Promise<T> {
    const { worktrees, repositoryRoot } = this.dependencies;
    return inTree({ worktrees, repositoryRoot, folder: this.folder }, name, commit, use);
  }

  /** Generates the contracts' code from the changed schemas, by the generator no change may touch. */
  private generate(tip: string, round: number): Promise<{ readonly tip: string } | { readonly problem: string }> {
    const { node, worktrees } = this.dependencies;
    return this.tree(`contracts-${round}`, tip, async (folder) => {
      const ran = await node(folder, contractsGenerator);
      if (!ran.passed) return { problem: `The contracts could not be generated from the schemas:\n${ran.output}` };
      // The working tree has the C# with the line ends its attributes ask for; git holds a line feed, and the loop's git reads no attributes.
      // Every file, as the change a revision starts from may hold some with other line ends, which are then no difference.
      const generated = join(folder, "contracts", "generated");
      for (const path of readdirSync(generated, { recursive: true, encoding: "utf8" }).map((name) => join(generated, name)).filter((name) => statSync(name).isFile())) {
        const text = readFileSync(path, "utf8");
        if (text.includes("\r\n")) writeFileSync(path, text.replaceAll("\r\n", "\n"));
      }
      return worktrees.stage(folder, ["contracts/generated"]) ? { tip: worktrees.commitStaged(folder, `Generate the contracts of ${this.id}\n`) } : { tip };
    });
  }

  /** Builds a commit's capture tool and runs the trial with it on both apps, again when it did not pass, since a desktop is easily disturbed. With `planned` one of these items has to count as covered by it. */
  private tryWith(name: string, commit: string, trial: Trial, planned: readonly string[] | null = null): Promise<TrialResult & { readonly isUnclear?: boolean }> {
    const { node, runTrial, countTrial, log } = this.dependencies;
    return this.tree(name, commit, async (tree) => {
      const built = await node(tree, captureTool, "dotnet");
      if (!built.passed) return { problem: `The capture tool does not build:\n${built.output}`, isUnclear: true };
      const caseFile = join(this.folder, `${name}.json`);
      const caseName = writeTrialCases(caseFile, trial, this.cases);
      log(`Ability ${this.id}: ${name} on the real apps.`);
      for (let attempt = 1; ; attempt++) {
        const run = await runTrial({ loopId: this.loopId, tree, caseFile, caseName });
        const result = "problem" in run ? { problem: run.problem, isUnclear: run.isLate === true } : judgeTrial(run);
        if (result.problem === null && planned !== null && !("problem" in run)) {
          const count = await countTrial({ tree, caseFile, caseName, runFolder: run.runFolder });
          if ("problem" in count) return { problem: `The trial passes in both apps, but the changed program fails to measure what it covers:\n${count.problem}` };
          const found = countedItems(planned, count.covered);
          if ("problem" in found) return found;
          this.counted = found.counted;
        }
        if (result.problem === null || attempt === 2) return result;
      }
    });
  }

  /** What failed of the window tests a commit adds, on this machine; a null problem when they pass, and null without any. */
  async windowTests(name: string, commit: string): Promise<Awaited<ReturnType<WindowTestRun>> | null> {
    const { git, runWindowTests, log } = this.dependencies;
    const added = git(["diff", "--name-only", "--no-renames", "--diff-filter=A", "-z", this.base, commit, "--"]).split("\0").filter((path) => newHostedTest.test(path));
    if (added.length === 0) return null;
    log(`Ability ${this.id}: its window tests on this machine.`);
    return this.tree(name, commit, (tree) => runWindowTests({ loopId: this.loopId, tree, folder: join(this.folder, `${name}-results`), classes: added.map((path) => basename(path, ".cs")) }));
  }

  /** Why the trial does not pass with the change, covers none of the `planned` items, or passes without the change, or a window test fails for the first times; or null. */
  private async prove(tip: string, trial: Trial, round: number, planned: readonly string[]): Promise<string | null> {
    const result = await this.tryWith(`trial-${round}`, tip, trial, planned);
    if (result.problem !== null) return result.problem;
    this.differing = result.differing;
    const failed = await this.windowTests(`windows-${round}`, tip);
    this.ranWindowTests = failed !== null;
    this.failedWindowTests = failed?.failed ?? [];
    if (failed !== null && failed.problem !== null) {
      const isSettledByCi = this.failedWindowTests.length > 0 && (++this.windowFailures > maximumWindowFailures || round === maximumRounds);
      if (!isSettledByCi) return `The trial passes, but the window tests of the change fail on this machine:\n${failed.problem}`;
      this.dependencies.log(`Ability ${this.id}: its window tests still fail on this machine, which CI has to settle.`);
    }
    const without = await this.tryWith(`trial-${round}-unchanged`, this.base, trial);
    if (without.isUnclear === true) throw new SetupError(`the trial could not be compared with the unchanged tool: ${without.problem}`);
    return without.problem === null ? "The trial also passes with the unchanged capture tool, so it does not show the ability." : null;
  }
}

/**
 * Between two threads of a loop, or once it has nothing else to do: takes in a proposal somebody merged, and else, when its
 * coverage goal counts what no case can reach, finds the ability that is missing, builds it, tries it in the real app and
 * proposes it as a pull request, which it never merges, and revises while CI refuses it or a reviewer comments. One proposal is open at a time. What fails is recorded and part of the
 * result, never an error; only an interruption is one.
 */
export async function developAbility(dependencies: AbilityDependencies, request: AbilityRequest): Promise<RepairResult> {
  const { host, selfFolder, now, log, signal, names, settings, git } = dependencies;
  const isBeside = request.only === "beside";
  let ability: Ability | null = null;
  const record = (change: Partial<Ability>) => {
    ability = { ...ability!, ...change };
    recordAbility(selfFolder, ability);
  };
  const end = (outcome: Ability["outcome"], reason: string | null) => record({ outcome, reason, endedUtc: now().toISOString() });
  const begin = (found: Gap) => {
    const abilityId = dependencies.newAbilityId();
    mkdirSync(join(selfFolder, abilityId), { recursive: true });
    record({ abilityId, loopId: request.loopId, thread: found.thread, signature: found.signature, startedUtc: now().toISOString(), endedUtc: null, title: "", outcome: "running", reason: null, pullRequest: null, commit: null });
    return abilityId;
  };
  const evidencePath = (id: string) => join(selfFolder, id, "change.json");
  const waits = (pullRequest: string): RepairResult => ({ goOn: false, reason: `the proposal ${pullRequest} waits for a review: merge or close it`, waitsFor: pullRequest });
  const publish = async (evidence: AbilityEvidence, commit: string, branch: string) => {
    await waitForOthers(dependencies, abilityBranch(evidence.abilityId));
    const { url } = openAbility(dependencies, evidence, commit, branch, names);
    record({ pullRequest: url, outcome: "proposed", reason: null });
    log(`Ability ${evidence.abilityId}: ${url} proposes it and waits for a review.`);
    return waits(url);
  };
  const [plans, writes, reviews] = roles.map(([, kind]) => settings.jobs[kind]);
  const models = [plans, writes, reviews].map((choice, index) => ({ step: roles[index]![0], model: choice!.model }));
  const sameModel = writes!.provider === reviews!.provider && writes!.model === reviews!.model ? "the profile gives self-dev and self-review the same model" : null;
  /** The tree of an approved ability with its OpenSpec change. */
  const recorded = (evidence: AbilityEvidence, tip: string) => {
    const name = recordName("ability", evidence.abilityId, evidence.plan.title);
    const specs = specsIn(git, tip, name);
    return treeWithOpen(dependencies, name, abilityRecord(evidence, names, specs), specs, tip);
  };
  /** What the last revision wrote on top of the proposal's commit and did not push, or null. */
  const leftWork = (item: Ability): { readonly tip: string; readonly why: string; readonly trial: string | null } | null => {
    const reasons = (item.revisions ?? []).filter((past) => past.commit === item.commit).map((past) => past.reason ?? "it was interrupted");
    const past = (item.revisions ?? []).filter((other) => other.commit === item.commit);
    const open = [...new Set(past.flatMap((other) => other.open ?? []))].slice(-2);
    const why = [[...new Set(reasons)].join("\nand then: "), ...open.map((points) => `This was open, and may be answered by now: ${points}`)].join("\n");
    const tip = git(["for-each-ref", "--format=%(objectname)", `refs/heads/${workBranch(item.abilityId)}`]).trim();
    return tip !== "" && tip !== item.commit && isAncestor(git, item.commit!, tip) ? { tip, why, trial: past.flatMap((other) => other.trial ?? []).at(-1) ?? null } : null;
  };
  /** Revises an open proposal; whatever comes of it, the proposal stays open and waits for a review. */
  const revise = async (item: Ability, pull: PullRequest, objection: Objection): Promise<RepairResult> => {
    const { abilityId } = item;
    const reference = `refs/${abilityBranch(abilityId)}`;
    const made = unpushed(item);
    const earlier = made === null ? item.revisions ?? [] : item.revisions!.slice(0, -1);
    let revision: Revision = made ?? { commit: objection.commit, remarks: [...objection.remarks], startedUtc: now().toISOString(), made: null, outcome: "running", reason: null };
    const write = (change: Partial<Revision>, commit = item.commit) => {
      revision = { ...revision, ...change };
      recordAbility(selfFolder, { ...item, commit, revisions: [...earlier, revision] });
    };
    const push = async (evidence: AbilityEvidence, commit: string) => {
      await waitForOthers(dependencies, abilityBranch(abilityId));
      pushRevision(dependencies, evidence, commit, pull, names);
      write({ outcome: "pushed", reason: null }, commit);
      log(`Ability ${abilityId}: ${pull.url} was revised for ${evidence.revised!.at(-1)}.`);
    };
    try {
      write({});
      const text = textOf(evidencePath(abilityId));
      if (text === null || item.commit === null || git(["for-each-ref", "--format=%(objectname)", reference]).trim() === "") throw new SetupError("its record or commit is gone");
      const before = JSON.parse(text) as AbilityEvidence;
      if (made !== null) {
        git(["update-ref", reference, made.made]);
        await push(before, made.made);
        return waits(pull.url);
      }
      if (sameModel !== null) throw new SetupError(sameModel);
      let said = objection.text();
      if (said === "") throw new Ended("gave_up", "CI names no job that failed");
      log(`Ability ${abilityId}: revising it for ${objection.what}.`);
      const base = git(["merge-base", item.commit, host.fetch(pull.base)!]).trim();
      const work = new AbilityWork(dependencies, abilityId, base, request.loopId, readGap(dependencies.threadFolder(item.thread), item.thread), join(selfFolder, abilityId, `revision-${earlier.length + 1}`));
      const left = leftWork(item);
      // Only a hint for the developer: a lane that fails does not end the revision. What was left was perhaps not approved, so it does not run.
      const here = left !== null ? null : await work.windowTests("windows-before", item.commit).catch((error: unknown) => {
        if (signal?.aborted === true || dependencies.stopRequested() || !(error instanceof SetupError)) throw error;
        log(`Ability ${abilityId}: its window tests could not run on this machine, ${error.message}`);
        return null;
      });
      if (here !== null && here.isLate !== true) said += `\n\nThe window tests of the proposal, run on this PC just now: ${here.problem === null ? "each passes here, at least in one of three runs." : `some fail here, too:\n${here.problem}`}`;
      const { tip, ...result } = await work.build(before.plan, { tip: item.commit, left, objection: said, trial: left?.trial ?? before.trial, leftOpen: ({ source, text }, last) => write({ open: `${source}: ${text.slice(0, keptOpen)}`, ...(last === null || last.trial === "" ? {} : { trial: last.trial }) }) });
      const evidence: AbilityEvidence = { ...before, ...result, models, revised: [...(before.revised ?? []), objection.what] };
      const commit = commitRevision(git, evidence, item.commit, recorded(evidence, tip));
      writeFileSync(evidencePath(abilityId), JSON.stringify(evidence, null, 2));
      write({ made: commit });
      git(["update-ref", reference, commit]);
      await push(evidence, commit);
    } catch (error) {
      if (signal?.aborted === true) throw error;
      const isCutShort = !(error instanceof Ended) || error.isCutShort;
      write({ outcome: isCutShort ? "blocked" : "nothing", reason: (error as Error).message });
      log(`Ability ${abilityId}: its proposal was not revised, ${(error as Error).message}`);
      if (isCutShort) return { ...waits(pull.url), isCutShort, ...(isExpected(error) ? { isUnknown: true } : {}) };
    }
    return waits(pull.url);
  };
  try {
    if (request.only !== "takeIn") for (const item of readAbilities(selfFolder).filter((other) => other.outcome === "running")) recordAbility(selfFolder, { ...item, outcome: "blocked", reason: "it was interrupted", endedUtc: now().toISOString() });
    const gap = request.isEarlier === true ? null : readGap(dependencies.threadFolder(request.thread), request.thread);
    const fetched = () => {
      const branch = host.defaultBranch();
      const base = host.fetch(branch);
      if (base === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
      return { branch, base, blocker: dependencies.blocker(base, branch) };
    };
    const takeIn = (branch: string, base: string): RepairResult => {
      dependencies.update(base, branch);
      return { goOn: true, reason: `${branch} held a newer program, which the loop now runs` };
    };
    // A merge is recorded once the program is taken in, so that a failure in between is made up for at the next look.
    const merges: (() => void)[] = [];
    const settle = <T extends { readonly outcome: string }>(write: (item: T) => void) => (item: T) => (item.outcome === "merged" ? void merges.push(() => write(item)) : write(item));
    const open = [
      ...settleProposals(host, readRepairs(selfFolder), now, settle((item) => recordRepair(selfFolder, item))), ...settleProposals(host, readAbilities(selfFolder), now, settle((item) => recordAbility(selfFolder, item))),
    ];
    settleProposals(host, readTools(selfFolder), now, settle((item) => recordTool(selfFolder, item)));
    const later = (reason: string): RepairResult => ({ goOn: false, reason: `${reason}, which the loop takes in between two threads`, awaitsProgram: true });
    if (merges.length > 0 && isBeside) return later("a proposal was merged");
    if (merges.length > 0) {
      const { branch, base, blocker } = fetched();
      if (blocker !== null) return { goOn: false, reason: `a merged proposal cannot be taken in: ${blocker}` };
      const result = dependencies.bringsProgram(base) ? takeIn(branch, base) : { goOn: true, reason: "the merged proposal is in the program already" };
      for (const write of merges) write();
      return result;
    }
    const due = () => (gap === null ? (request.isEarlier === true ? "the loop has not measured its coverage yet" : "no item of a coverage goal is out of the cases' reach") : notDue(readAbilities(selfFolder), gap, now(), request.isIdle, dependencies.isLimited));
    if (request.only === "takeIn") {
      const goesOn = { goOn: false, reason: "its work on the program goes on beside the next thread" };
      if (due() !== null) return goesOn;
      const { branch, base, blocker } = fetched();
      return blocker === null && dependencies.bringsProgram(base) ? takeIn(branch, base) : goesOn;
    }
    const approved = readAbilities(selfFolder).find((item) => item.outcome === "waiting");
    if (approved !== undefined) {
      ability = approved;
      const text = textOf(evidencePath(approved.abilityId));
      const isKept = text !== null && approved.commit !== null && git(["for-each-ref", "--format=%(objectname)", `refs/${abilityBranch(approved.abilityId)}`]).trim() === approved.commit;
      if (!isKept) end("gave_up", "its record or commit is gone");
      else if (now().getTime() - Date.parse(approved.startedUtc) > waitingMilliseconds) end("not_merged", `it could not be opened within a week: ${approved.reason ?? "unknown"}`);
      else return await publish(JSON.parse(text) as AbilityEvidence, approved.commit!, host.defaultBranch());
      ability = null;
    }
    for (const item of readAbilities(selfFolder).filter((other) => other.outcome === "proposed")) {
      const pull = host.list().find((other) => other.url === item.pullRequest);
      const objection = pull === undefined ? null : objectionTo(host, item, pull, now(), dependencies.isLimited);
      if (objection !== null) return await revise(item, pull!, objection);
    }
    if (open.length > 0) return waits(open.at(-1)!.pullRequest!);
    const reason = due();
    if (gap === null || reason !== null) return { goOn: false, reason: reason! };
    const { branch, base, blocker: found } = fetched();
    const bringsProgram = dependencies.bringsProgram(base);
    if (bringsProgram && isBeside) return later(`${branch} holds a newer program`);
    // What a thread is doing in the checkout is no obstacle to work that leaves it alone.
    const blocker = isBeside ? null : found;
    if (blocker === null && bringsProgram) return takeIn(branch, base);
    for (;;) {
      const reason = due();
      if (reason !== null) return { goOn: false, reason };
      const earlier = readAbilities(selfFolder);
      const abilityId = begin(gap);
      const differs = dependencies.programDiffers(base);
      const obstacle = sameModel ?? blocker ?? (differs.length === 0 ? null : `the program here is not the one on ${branch}: ${differs.slice(0, 5).join(", ")}`);
      if (obstacle !== null) {
        end("blocked", obstacle);
        return { goOn: false, reason: obstacle };
      }
      try {
        log(`Ability ${abilityId}: ${gap.items.length} items are out of the cases' reach; looking for the ability that is missing.`);
        const work = new AbilityWork(dependencies, abilityId, base, request.loopId, gap);
        const plan = await work.plan(base, earlier.filter((item) => item.outcome !== "blocked" && item.outcome !== "running"));
        record({ title: plan.title.trim() });
        log(`Ability ${abilityId}: ${plan.title}`);
        const { tip, ...made } = await work.build(plan);
        const evidence: AbilityEvidence = { abilityId, plan, ...made, models };
        const commit = commitAbility(git, evidence, base, recorded(evidence, tip));
        writeFileSync(evidencePath(abilityId), JSON.stringify(evidence, null, 2));
        // Keeps the commit from git's cleaning until its branch is pushed.
        git(["update-ref", `refs/${abilityBranch(abilityId)}`, commit]);
        record({ commit, outcome: "waiting" });
        return await publish(evidence, commit, branch);
      } catch (error) {
        if (!(error instanceof Ended) || !(abilityOutcomes as readonly string[]).includes(error.outcome)) throw error;
        end(error.outcome as Ability["outcome"], error.message);
        log(`Ability ${abilityId}: ${error.outcome}, ${error.message}`);
        if (!request.isIdle) return { goOn: false, reason: error.message };
      }
    }
  } catch (error) {
    if (signal?.aborted === true) throw error;
    const known = error instanceof NotMerged || isExpected(error);
    const reason = known ? (error as Error).message : (error as Error).stack ?? String(error);
    const last = ability as Ability | null;
    if (last?.outcome === "waiting") {
      if (error instanceof NotMerged && !(error instanceof StillWaiting)) end("not_merged", reason);
      else record({ reason });
    } else if (last?.outcome === "running") end(known ? "blocked" : "gave_up", reason);
    // What GitHub does not answer says nothing about a proposal, and an approved ability is still to be opened.
    const isUnanswered = isExpected(error) || error instanceof StillWaiting;
    const open = isUnanswered ? [
      ...readRepairs(selfFolder).filter((item) => item.outcome === "proposed").map((item) => item.pullRequest ?? item.repairId),
      ...readAbilities(selfFolder).filter((item) => item.outcome === "proposed" || item.outcome === "waiting").map((item) => item.pullRequest ?? item.abilityId),
    ].at(-1) : undefined;
    return { goOn: false, reason, isCutShort: true, ...(open === undefined ? {} : { waitsFor: open, isUnknown: true }) };
  }
}

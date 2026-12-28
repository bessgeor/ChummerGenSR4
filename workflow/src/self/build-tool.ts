import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GoalChangeSchema, validateChange, type GoalChange } from "../goal/goal-schemas.js";
import { SetupError } from "../host/setup-error.js";
import {
  isExpected,
  NotMerged,
  StillWaiting,
  type MergeDependencies,
} from "../publication/merge-once-passed.js";
import type { PullRequest, PullRequestHost } from "../publication/pull-request-host.js";
import type { DueTool, OpenFinding } from "../retro/due-tool.js";
import { successText } from "../retro/success.js";
import type { Revision } from "./ability-history.js";
import { keptOpen, leftWork, objectionTo, unpushed, type Objection } from "./ability-revision.js";
import type { ProgramRepository } from "./program-repository.js";
import { selfDevPrompt, selfReviewPrompt, toolPromptVersion } from "./self-prompts.js";
import { openChange, waitForOthers } from "./self-publication.js";
import {
  maximumRounds,
  roles,
  waitingMilliseconds,
  type CheckoutDependencies,
  type RepairResult,
} from "./self-repair.js";
import { specsIn, toolRecord, treeWithOpen } from "./self-record.js";
import { recordName } from "./self-specs.js";
import {
  Ended,
  SelfWork,
  textOf,
  type MadeChange,
  type SelfTask,
  type SelfWorkDependencies,
} from "./self-work.js";
import { readTools, recordTool, toolOutcomes, type Tool } from "./tool-history.js";
import {
  proposalOf,
  ToolPlanSchema,
  toolPlanPrompt,
  validateToolPlan,
  type ToolPlan,
} from "./tool-prompts.js";
import {
  commitTool,
  commitToolRevision,
  describeTool,
  toolBranch,
  type KeptFinding,
  type ToolEvidence,
} from "./tool-publication.js";

export type ToolDependencies = SelfWorkDependencies &
  MergeDependencies &
  Pick<CheckoutDependencies, "programDiffers"> &
  Pick<ProgramRepository, "newPackages"> & {
    /** `out/self/`. */
    readonly selfFolder: string;
    readonly newToolId: () => string;
    /** Copies the jobs that show the finding into a folder. */
    readonly copyEvidence: (due: DueTool, folder: string) => void;
    /** Whether the daily limit of revisions applies now. */
    readonly isLimited: () => boolean;
    readonly runFiles: (loopId: string) => { readonly folders: readonly string[] };
  };

type ToolResult = Pick<RepairResult, "reason" | "isCutShort" | "awaitsProgram">;

/** An approved tool whose pull request is still to be opened. */
export const waitingTool = (selfFolder: string): Tool | null =>
  readTools(selfFolder).find((tool) => tool.outcome === "waiting") ?? null;

/** An open pull request of a tool, and what speaks against it that was not answered yet. */
type OpenObjection = {
  readonly tool: Tool;
  readonly pull: PullRequest;
  readonly objection: Objection;
};

/** What the loop has to answer about a tool's open pull request, or null. */
export function toolObjection(
  host: Pick<PullRequestHost, "list" | "remarks" | "gate" | "failures">,
  selfFolder: string,
  now: Date,
  isLimited: () => boolean,
): OpenObjection | null {
  const open = readTools(selfFolder).filter((tool) => tool.outcome === "proposed");
  if (open.length === 0) return null;
  const pulls = host.list().filter((pull) => pull.state === "OPEN");
  for (const tool of open) {
    const pull = pulls.find((item) => item.url === tool.pullRequest);
    const objection =
      pull === undefined ? null : objectionTo(host, tool, pull, now, isLimited);
    if (objection !== null) return { tool, pull: pull!, objection };
  }
  return null;
}

const titleOf = ({ plan }: ToolEvidence): string => `Loop proposal: ${plan.title.trim()}`;

const sameModel = "the profile gives self-dev and self-review the same model";

/** A finding with all that a job on it may know. */
function toldFinding({ finding }: OpenFinding) {
  const { exit: _, tools: __, ...told } = finding;
  return told;
}

const keptFinding = ({ finding }: OpenFinding): KeptFinding => ({
  title: finding.title,
  problem: finding.problem,
  extent: finding.extent,
  success: successText(finding.success!),
});

/** One tool, recorded at each step. */
class ToolWork {
  constructor(
    private readonly dependencies: ToolDependencies,
    private tool: Tool,
  ) {}

  private get folder(): string {
    return join(this.dependencies.selfFolder, this.tool.toolId);
  }

  private get evidencePath(): string {
    return join(this.folder, "change.json");
  }

  private get reference(): string {
    return `refs/${toolBranch(this.tool.toolId)}`;
  }

  private get evidenceFolder(): string {
    return join(this.folder, "evidence");
  }

  /** The folders its jobs may read. */
  private readable(): readonly string[] {
    const { folders } = this.dependencies.runFiles(this.tool.loopId);
    return [this.evidenceFolder, ...folders].filter((folder) => existsSync(folder));
  }

  /** The model of each step, or null when one would review its own work. */
  private choices(): ToolEvidence["models"] | null {
    const { jobs } = this.dependencies.settings;
    const [, writes, reviews] = roles.map(([, kind]) => jobs[kind]);
    if (writes!.provider === reviews!.provider && writes!.model === reviews!.model) return null;
    return roles.map(([step, kind]) => ({ step, model: jobs[kind].model }));
  }

  private work(
    base: string,
    folder: string,
    readable: readonly string[],
    context: Readonly<Record<string, unknown>>,
  ): SelfWork {
    return new SelfWork(this.dependencies, {
      id: this.tool.toolId,
      base,
      folder,
      subject: "tool",
      promptVersion: toolPromptVersion,
      readable,
      context: Object.fromEntries(
        Object.entries(context).map(([name, value]) => [name, JSON.stringify(value, null, 2)]),
      ),
    });
  }

  record(change: Partial<Tool>): void {
    this.tool = { ...this.tool, ...change };
    recordTool(this.dependencies.selfFolder, this.tool);
  }

  end(outcome: Tool["outcome"], reason: string | null): ToolResult {
    this.record({ outcome, reason, endedUtc: this.dependencies.now().toISOString() });
    const why = reason === null ? "" : `: ${reason}`;
    return { reason: `${this.tool.toolId} ended ${outcome}${why}` };
  }

  private async open(evidence: ToolEvidence, commit: string): Promise<ToolResult> {
    const { host, names } = this.dependencies;
    const branch = toolBranch(evidence.toolId);
    await waitForOthers(this.dependencies, branch);
    const title = titleOf(evidence);
    const body = describeTool(evidence, names);
    const base = host.defaultBranch();
    const { url } = openChange(this.dependencies, { branch, title, body }, commit, base);
    this.record({ pullRequest: url, outcome: "proposed", reason: null });
    return { reason: `${url} proposes "${evidence.plan.title.trim()}"` };
  }

  /** Opens the pull request of a tool that an earlier process left approved. */
  async goOn(): Promise<ToolResult> {
    const { commit, startedUtc, reason } = this.tool;
    const { git, now } = this.dependencies;
    const text = textOf(this.evidencePath);
    const kept = git(["for-each-ref", "--format=%(objectname)", this.reference]).trim();
    if (text === null || commit === null || kept !== commit)
      return this.end("gave_up", "its record or commit is gone");
    if (now().getTime() - Date.parse(startedUtc) > waitingMilliseconds)
      return this.end("not_merged", `it could not be opened within a week: ${reason ?? "unknown"}`);
    return await this.open(JSON.parse(text) as ToolEvidence, commit);
  }

  /** Plans the tool, has it written, reviewed and checked, and proposes it. */
  async build(due: DueTool, base: string, earlier: readonly Tool[]): Promise<ToolResult> {
    const { dependencies, folder, tool } = this;
    const { names, git, log } = dependencies;
    const models = this.choices();
    if (models === null) return this.end("blocked", sameModel);
    const others = new Map(due.others.map((other, index) => [`other-${index + 1}`, other]));
    dependencies.copyEvidence(due, this.evidenceFolder);
    const readable = this.readable();
    const told = [...others].map(([name, other]) => ({
      name,
      lookedAt: other.retro.topic,
      ...toldFinding(other),
    }));
    const planning = this.work(base, folder, readable, {
      "finding.json": toldFinding(due),
      ...(told.length === 0 ? {} : { "other-findings.json": told }),
    });
    const plan = await planning.answer<ToolPlan>({
      kind: "self-plan",
      source: { commit: base, branch: null },
      schema: ToolPlanSchema,
      validate: (answer) => validateToolPlan(answer, names, [...others.keys()]),
      prompt: (paths) =>
        toolPlanPrompt(paths, readable, earlier.map(describeEarlier), others.size > 0),
    });
    if (plan.outcome !== "build") {
      const outcome = plan.outcome === "stuck" ? "gave_up" : plan.outcome;
      return this.end(outcome, `${plan.cause} ${plan.reason}`);
    }
    const joined = plan.answers.map((name) => others.get(name)!);
    const also = joined.map(({ retro, finding }) => ({
      retroId: retro.retroId,
      finding: finding.title,
    }));
    this.record({ title: plan.title.trim(), ...(also.length === 0 ? {} : { also }) });
    log(`Tool ${tool.toolId}, a part of the goal ${tool.goal}: ${plan.title}`);
    const work = this.work(base, folder, readable, {
      "finding.json": {
        ...toldFinding(due),
        ...(joined.length === 0 ? {} : { also: joined.map(toldFinding) }),
      },
    });
    const { reviews: reviewed, tip, ...made } = await this.make(work, plan, readable);
    const evidence: ToolEvidence = {
      toolId: tool.toolId,
      goal: tool.goal,
      finding: {
        ...keptFinding(due),
        ...(joined.length === 0 ? {} : { also: joined.map(keptFinding) }),
      },
      plan,
      summary: made.summary,
      reviews: reviewed,
      models,
      files: made.files,
      tests: made.tests,
    };
    const commit = commitTool(git, evidence, base, this.recorded(evidence, tip));
    writeFileSync(this.evidencePath, JSON.stringify(evidence, null, 2));
    // Keeps the commit from git's cleaning until its branch is pushed.
    git(["update-ref", this.reference, commit]);
    this.record({ commit, outcome: "waiting" });
    return await this.open(evidence, commit);
  }

  /** The change of a plan, written, reviewed and checked; with `from`, that of its revision. */
  private async make(
    work: SelfWork,
    plan: ToolPlan,
    readable: readonly string[],
    from: Pick<SelfTask<GoalChange>, "from" | "leftOpen"> = {},
  ): Promise<MadeChange<GoalChange>> {
    const proposal = proposalOf(plan);
    const specs = { name: this.recordName(plan), isRequired: false };
    const objection = from.from?.feedback.text;
    return await work.change<GoalChange>({
      reach: "proposal",
      schema: GoalChangeSchema,
      validate: validateChange,
      rounds: maximumRounds,
      specs,
      ...from,
      dev: (paths, feedback, { size, goalRules }) =>
        selfDevPrompt(
          paths,
          readable,
          proposal,
          feedback,
          size,
          specs,
          "finding",
          goalRules,
          objection !== undefined,
        ),
      review: (paths, diff, reviewed, _change, since, goalRules) =>
        selfReviewPrompt(
          paths,
          readable,
          proposal,
          diff,
          reviewed,
          specs,
          "finding",
          goalRules,
          objection === undefined ? null : { objection, since: since ?? "" },
        ),
    });
  }

  private recordName(plan: ToolPlan): string {
    return recordName("proposal", this.tool.toolId, plan.title);
  }

  /** The tree of an approved change with its OpenSpec change. */
  private recorded(evidence: ToolEvidence, tip: string): string {
    const { git, names } = this.dependencies;
    const name = this.recordName(evidence.plan);
    const texts = specsIn(git, tip, name);
    return treeWithOpen(this.dependencies, name, toolRecord(evidence, names, texts), texts, tip);
  }

  /** Revises its open pull request, which waits for a review whatever comes of it. */
  async revise({ pull, objection }: OpenObjection): Promise<ToolResult> {
    const { git, now, log, signal } = this.dependencies;
    const { toolId } = this.tool;
    const made = unpushed(this.tool);
    const earlier = (this.tool.revisions ?? []).slice(0, made === null ? undefined : -1);
    let revision: Revision = made ?? {
      commit: objection.commit,
      remarks: [...objection.remarks],
      startedUtc: now().toISOString(),
      made: null,
      outcome: "running",
      reason: null,
    };
    const write = (change: Partial<Revision>, commit = this.tool.commit) => {
      revision = { ...revision, ...change };
      this.record({ commit, revisions: [...earlier, revision] });
    };
    try {
      write({});
      const text = textOf(this.evidencePath);
      const kept = git(["for-each-ref", "--format=%(objectname)", this.reference]).trim();
      if (text === null || kept === "") throw new SetupError("its record or commit is gone");
      const before = JSON.parse(text) as ToolEvidence;
      let evidence = before;
      let commit = made?.made ?? null;
      if (commit === null) {
        log(`Tool ${toolId}: revising it for ${objection.what}.`);
        const folder = join(this.folder, `revision-${earlier.length + 1}`);
        const leftOpen = (open: string) => write({ open });
        const { tip, evidence: revised } = await this.answer(
          before,
          { pull, objection },
          folder,
          leftOpen,
        );
        evidence = revised;
        commit = commitToolRevision(git, evidence, this.tool.commit!, this.recorded(evidence, tip));
        writeFileSync(this.evidencePath, JSON.stringify(evidence, null, 2));
        write({ made: commit });
      }
      git(["update-ref", this.reference, commit]);
      await this.push(evidence, commit, pull);
      write({ outcome: "pushed", reason: null }, commit);
      return { reason: `${pull.url} was revised for ${evidence.revised!.at(-1)}` };
    } catch (error) {
      if (signal?.aborted === true) throw error;
      const isCutShort = !(error instanceof Ended) || error.isCutShort;
      const { message } = error as Error;
      write({ outcome: isCutShort ? "blocked" : "nothing", reason: message });
      return { reason: `${pull.url} was not revised, ${message}`, isCutShort };
    }
  }

  /** The proposal with a change that answers what speaks against it. */
  private async answer(
    before: ToolEvidence,
    { pull, objection }: Omit<OpenObjection, "tool">,
    folder: string,
    leftOpen: (open: string) => void,
  ): Promise<{ readonly tip: string; readonly evidence: ToolEvidence }> {
    const { dependencies, tool } = this;
    const { git, host } = dependencies;
    const choices = this.choices();
    if (choices === null) throw new SetupError(sameModel);
    const text = objection.text();
    if (text === "") throw new Ended("gave_up", "CI names no job that failed");
    const branch = host.fetch(pull.base);
    if (branch === null) throw new SetupError(`The remote repository has no branch ${pull.base}.`);
    const base = git(["merge-base", tool.commit!, branch]).trim();
    const packages = dependencies.newPackages(base);
    if (packages.length > 0)
      throw new SetupError(`it changes ${packages.join(", ")}, which needs an install first`);
    const readable = this.readable();
    const work = this.work(base, folder, readable, { "finding.json": before.finding });
    const left = leftWork(git, tool.toolId, tool);
    const { tip, summary, reviews, files, tests } = await this.make(work, before.plan, readable, {
      from: {
        tip: tool.commit!,
        ...(left === null ? {} : { left }),
        feedback: { source: "its open pull request", text },
      },
      leftOpen: (open) => leftOpen(`${open.source}: ${open.text.slice(0, keptOpen)}`),
    });
    const revised = [...(before.revised ?? []), objection.what];
    const evidence = { ...before, summary, reviews, files, tests, models: choices, revised };
    return { tip, evidence };
  }

  /** Pushes a revision to the open pull request and describes it anew. */
  private async push(evidence: ToolEvidence, commit: string, pull: PullRequest): Promise<void> {
    const { host, names } = this.dependencies;
    const branch = toolBranch(evidence.toolId);
    await waitForOthers(this.dependencies, branch);
    if (pull.headCommit !== commit) host.push(commit, branch);
    host.describe(pull.number, { title: titleOf(evidence), body: describeTool(evidence, names) });
  }

  /** What an error makes of the tool; one that is not the work's own ends nothing for good. */
  failed(error: unknown): ToolResult {
    const isKnown = isExpected(error) || error instanceof NotMerged || error instanceof Ended;
    const { message, stack } = error as Error;
    const reason = isKnown ? message : (stack ?? message);
    if (this.tool.outcome === "waiting") {
      if (error instanceof NotMerged && !(error instanceof StillWaiting))
        return this.end("not_merged", reason);
      this.record({ reason });
      return { reason, isCutShort: true };
    }
    if (error instanceof Ended && !error.isCutShort) {
      const outcome = toolOutcomes.find((known) => known === error.outcome) ?? "gave_up";
      return this.end(outcome, reason);
    }
    return { ...this.end(isKnown ? "blocked" : "gave_up", reason), isCutShort: true };
  }
}

function describeEarlier({ title, finding, outcome, reason }: Tool): string {
  const what = title === "" ? `for "${finding}"` : `"${title}" for "${finding}"`;
  return `- ${what}: ${outcome}${reason === null ? "" : `, ${reason}`}`;
}

/** How much of the earlier work the plan is told. */
const toldEarlier = 10;

/**
 * Builds what a finding of a retro says the loop lacks, beside the loop's threads. Without one it
 * opens the pull request of a tool that was approved before, or revises an open one that CI
 * refused or a member of the repository commented on. It is a proposal, which the loop never
 * merges.
 * What fails is recorded and part of the result; only an interruption is an error.
 */
export async function buildTool(
  dependencies: ToolDependencies,
  loopId: string,
  due: DueTool | null,
): Promise<ToolResult> {
  const { host, selfFolder, now, signal } = dependencies;
  const waiting = waitingTool(selfFolder);
  let work: ToolWork | null = waiting === null ? null : new ToolWork(dependencies, waiting);
  try {
    if (work !== null) return await work.goOn();
    if (due === null) {
      const found = toolObjection(host, selfFolder, now(), dependencies.isLimited);
      if (found === null) return { reason: "nothing is to be built" };
      return await new ToolWork(dependencies, found.tool).revise(found);
    }
    for (const tool of readTools(selfFolder).filter((item) => item.outcome === "running"))
      new ToolWork(dependencies, tool).end("blocked", "it was interrupted");
    const branch = host.defaultBranch();
    const base = host.fetch(branch);
    if (base === null) throw new SetupError(`The remote repository has no branch ${branch}.`);
    // The tool is made and checked in trees of its own, with the packages that are installed here.
    const packages = dependencies.newPackages(base);
    if (packages.length > 0) {
      const reason = `${branch} changes ${packages.join(", ")}, which needs an install first`;
      return { reason, awaitsProgram: true };
    }
    // A newer program there is no obstacle: only what somebody changed here is.
    const taken = dependencies.git(["merge-base", "HEAD", base]).trim();
    const differs = dependencies.programDiffers(taken);
    if (differs.length > 0) {
      const files = differs.slice(0, 5).join(", ");
      return { reason: `the program here is not the one it took from ${branch}: ${files}`, isCutShort: true };
    }
    const earlier = readTools(selfFolder).filter((tool) => tool.outcome !== "blocked");
    const toolId = dependencies.newToolId();
    mkdirSync(join(selfFolder, toolId), { recursive: true });
    work = new ToolWork(dependencies, {
      toolId,
      loopId,
      retroId: due.retro.retroId,
      finding: due.finding.title,
      goal: due.goal,
      startedUtc: now().toISOString(),
      endedUtc: null,
      title: "",
      outcome: "running",
      reason: null,
      pullRequest: null,
      commit: null,
    });
    work.record({});
    return await work.build(due, base, earlier.slice(-toldEarlier));
  } catch (error) {
    if (signal?.aborted === true) throw error;
    if (work !== null) return work.failed(error);
    if (!isExpected(error)) throw error;
    return { reason: error.message, isCutShort: true };
  }
}

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GoalChangeSchema, validateChange, type GoalChange } from "../goal/goal-schemas.js";
import { SetupError } from "../host/setup-error.js";
import {
  isExpected,
  NotMerged,
  StillWaiting,
  type MergeDependencies,
} from "../publication/merge-once-passed.js";
import type { DueTool } from "../retro/due-tool.js";
import { successText } from "../retro/success.js";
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
import { Ended, SelfWork, textOf, type SelfWorkDependencies } from "./self-work.js";
import { readTools, recordTool, toolOutcomes, type Tool } from "./tool-history.js";
import {
  proposalOf,
  ToolPlanSchema,
  toolPlanPrompt,
  validateToolPlan,
  type ToolPlan,
} from "./tool-prompts.js";
import { commitTool, describeTool, toolBranch, type ToolEvidence } from "./tool-publication.js";

export type ToolDependencies = SelfWorkDependencies &
  MergeDependencies &
  Pick<CheckoutDependencies, "programDiffers"> &
  Pick<ProgramRepository, "newPackages"> & {
    /** `out/self/`. */
    readonly selfFolder: string;
    readonly newToolId: () => string;
    /** Copies the jobs that show the finding into a folder. */
    readonly copyEvidence: (due: DueTool, folder: string) => void;
    readonly runFiles: (loopId: string) => { readonly folders: readonly string[] };
  };

type ToolResult = Pick<RepairResult, "reason" | "isCutShort" | "awaitsProgram">;

/** An approved tool whose pull request is still to be opened. */
export const waitingTool = (selfFolder: string): Tool | null =>
  readTools(selfFolder).find((tool) => tool.outcome === "waiting") ?? null;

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
    const title = `Loop proposal: ${evidence.plan.title.trim()}`;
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
    const { names, settings, git, log } = dependencies;
    const choices = roles.map(([step, kind]) => ({ step, choice: settings.jobs[kind] }));
    const [, writes, reviews] = choices.map(({ choice }) => choice);
    if (writes!.provider === reviews!.provider && writes!.model === reviews!.model)
      return this.end("blocked", "the profile gives self-dev and self-review the same model");
    const { finding } = due;
    const evidenceFolder = join(folder, "evidence");
    dependencies.copyEvidence(due, evidenceFolder);
    const { exit: _, tools: __, ...shown } = finding;
    const readable = [evidenceFolder, ...dependencies.runFiles(tool.loopId).folders];
    const work = new SelfWork(dependencies, {
      id: tool.toolId,
      base,
      folder,
      subject: "tool",
      promptVersion: toolPromptVersion,
      readable,
      context: { "finding.json": JSON.stringify(shown, null, 2) },
    });
    const plan = await work.answer<ToolPlan>({
      kind: "self-plan",
      source: { commit: base, branch: null },
      schema: ToolPlanSchema,
      validate: (answer) => validateToolPlan(answer, names),
      prompt: (paths) => toolPlanPrompt(paths, readable, earlier.map(describeEarlier)),
    });
    if (plan.outcome !== "build") {
      const outcome = plan.outcome === "stuck" ? "gave_up" : plan.outcome;
      return this.end(outcome, `${plan.cause} ${plan.reason}`);
    }
    this.record({ title: plan.title.trim() });
    log(`Tool ${tool.toolId}, a part of the goal ${tool.goal}: ${plan.title}`);
    const proposal = proposalOf(plan);
    const specs = { name: recordName("proposal", tool.toolId, plan.title), isRequired: false };
    const made = await work.change<GoalChange>({
      reach: "proposal",
      schema: GoalChangeSchema,
      validate: validateChange,
      rounds: maximumRounds,
      specs,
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
        ),
      review: (paths, diff, reviewed, _change, _since, goalRules) =>
        selfReviewPrompt(
          paths,
          readable,
          proposal,
          diff,
          reviewed,
          specs,
          "finding",
          goalRules,
        ),
    });
    const evidence: ToolEvidence = {
      toolId: tool.toolId,
      goal: tool.goal,
      finding: {
        title: finding.title,
        problem: finding.problem,
        extent: finding.extent,
        success: successText(finding.success!),
      },
      plan,
      summary: made.summary,
      reviews: made.reviews,
      models: choices.map(({ step, choice }) => ({ step, model: choice!.model })),
      files: made.files,
      tests: made.tests,
    };
    const texts = specsIn(git, made.tip, specs.name);
    const record = toolRecord(evidence, names, texts);
    const tree = treeWithOpen(dependencies, specs.name, record, texts, made.tip);
    const commit = commitTool(git, evidence, base, tree);
    writeFileSync(this.evidencePath, JSON.stringify(evidence, null, 2));
    // Keeps the commit from git's cleaning until its branch is pushed.
    git(["update-ref", this.reference, commit]);
    this.record({ commit, outcome: "waiting" });
    return await this.open(evidence, commit);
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
 * Builds what a finding of a retro says the loop lacks, beside the loop's threads, or opens the
 * pull request of one that was approved before. It is a proposal, which the loop never merges.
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
    if (due === null) return { reason: "nothing is to be built" };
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

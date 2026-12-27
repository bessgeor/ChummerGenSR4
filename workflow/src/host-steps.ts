import { join } from "node:path";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import type { PlannedCase } from "./cases/case-plan.js";
import type { InventoryInput, TriageInput, WorkflowSteps } from "./graph/workflow-graph.js";
import type { TriageSummary } from "./graph/workflow-state.js";
import { CoverageGoalSchema, currentGoal, type CoverageGoal } from "./goal/goal-file.js";
import { placeOriginal, type InstrumentHost } from "./coverage/original-app.js";
import type { HostRunner } from "./host/host-runner.js";
import type { ScratchFolder } from "./host/scratch-folder.js";
import { recordCandidateSha256, recordCandidateSource } from "./diagnosis/candidate-source.js";
import { compiledSourceIdentity, processGit } from "./diagnosis/source-snapshot.js";
import { SetupError } from "./host/setup-error.js";
import { defaultScopeFile, plannedCaptures, writeInventory, type InventorySummary } from "./inventory/inventory-service.js";
import type { RunOptions } from "./options/run-options.js";
import type { WorkflowPaths } from "./paths.js";
import { candidateBuildArguments } from "./steps/candidate-build.js";
import { readEnvironmentFingerprint, runCaptureRunner, type CaptureStep } from "./steps/capture-step.js";
import { requireCurrentReport, type CompareStep } from "./steps/compare-step.js";
import { sha256File } from "./steps/fingerprint.js";
import { captureInputs, changedInputs, fingerprintInputs, type InputFingerprints } from "./steps/input-fingerprints.js";
import type { StepContext, StepOutcome } from "./steps/step-outcome.js";
import type { StepStore } from "./steps/step-store.js";
import { runRetake, type RetakeInput, type RetakeSummary } from "./triage/retake.js";
import { runTriage } from "./triage/triage.js";
import { adapter } from "./adapter.js";

const toolProjects = ["Parity.Capture", "Parity.Compare"];

/** The graph's steps on the real host: builds, the parity tools and triage. */
export class HostSteps implements WorkflowSteps {
  constructor(
    private readonly paths: WorkflowPaths,
    private readonly host: HostRunner,
    private readonly captureStep: CaptureStep,
    private readonly compareStep: CompareStep,
    private readonly stepStore: StepStore,
    private readonly now: () => Date,
    private readonly createScratchFolder: (prefix: string, parent?: string) => ScratchFolder,
    /** Makes an app note its methods; only a workflow whose threads can have a goal has it. */
    private readonly instrument?: InstrumentHost,
  ) {}

  get captureLanes(): number {
    return this.host.lanes.length;
  }

  async build(options: RunOptions, buildCandidate: boolean, signal?: AbortSignal): Promise<InputFingerprints> {
    // The candidate and the tools share no project, so they build side by side in the CPU pool.
    const candidate = !buildCandidate ? Promise.resolve()
      : options.goal?.coverage == null ? this.buildCandidate(signal) : this.placeOriginal(options.goal.coverage, signal);
    const tools = this.buildTools(signal);
    const [candidateBuild, toolBuilds] = await Promise.allSettled([candidate, tools]);
    for (const build of [candidateBuild, toolBuilds]) {
      if (build.status === "rejected") throw build.reason;
    }
    const environment = await readEnvironmentFingerprint(this.paths, this.host, this.createScratchFolder, "environment thread", signal);
    return fingerprintInputs(this.paths, options, environment);
  }

  /**
   * Builds the candidate and records the compiled source it was built from, taken before the build so an edit during it
   * shows, and the SHA-256 of the candidate it produced.
   */
  async buildCandidate(signal?: AbortSignal): Promise<void> {
    const compiled = await compiledSourceIdentity(this.paths.repositoryRoot, processGit(this.paths.repositoryRoot));
    const status = await this.host.run({
      resource: "cpu", label: "build candidate", command: process.execPath,
      args: candidateBuildArguments(this.paths),
      ...(signal === undefined ? {} : { signal }),
    });
    if (status !== 0) throw new SetupError(`The candidate build failed (exit ${status}); nothing was captured.`);
    recordCandidateSource(this.paths, compiled);
    recordCandidateSha256(this.paths, await sha256File(join(this.paths.candidateApp, adapter.executable)));
  }

  /** A thread that only covers captures the original beside a copy of it that notes its methods, and no build. */
  private placeOriginal(goal: CoverageGoal, signal?: AbortSignal): Promise<void> {
    if (this.instrument === undefined) throw new SetupError("Only a workflow thread can cover for a goal.");
    return placeOriginal(this.paths, this.host, this.instrument, currentGoal(this.paths.repositoryRoot, goal, CoverageGoalSchema).measure.library, signal);
  }

  private async buildTools(signal: AbortSignal | undefined): Promise<void> {
    // One after the other: both projects build the shared Parity.Cases and Parity.Imaging projects.
    for (const project of toolProjects) {
      const status = await this.host.run({
        resource: "cpu", label: `build ${project}`, command: "dotnet",
        args: ["build", join(this.paths.harnessRoot, "parity", "src", project, `${project}.csproj`), "-c", "Release", "--nologo", "-v", "quiet"],
        ...(signal === undefined ? {} : { signal }),
      });
      if (status !== 0) throw new SetupError(`The ${project} build failed (exit ${status}).`);
    }
  }
  capture(context: StepContext, item: PlannedCase): Promise<StepOutcome> {
    return this.captureStep.run(context, item);
  }

  compare(context: StepContext, capture: StepOutcome): Promise<StepOutcome> {
    return this.compareStep.run(context, capture);
  }

  async triage(input: TriageInput, store: BaseStore): Promise<TriageSummary> {
    for (const outcome of Object.values(input.compares)) await requireCurrentReport(this.stepStore, outcome);
    return runTriage(input, store, this.paths.threadFolder(input.threadId), this.now());
  }

  retake(input: RetakeInput, store: BaseStore): Promise<RetakeSummary> {
    return runRetake(input, store, {
      requireSameInputs: async () => {
        const changed: string[] = await changedInputs(this.paths, input.options, input.fingerprints, captureInputs);
        if (await readEnvironmentFingerprint(this.paths, this.host, this.createScratchFolder, "environment retake", input.signal) !== input.fingerprints.environment) changed.push("environment");
        if (changed.length > 0) throw new SetupError(`Retake: inputs changed since the thread started (${changed.join(", ")}); start a new thread.`);
      },
      capture: ({ cases, captures, options, signal }) => runCaptureRunner({
        paths: this.paths, host: this.host, createScratchFolder: this.createScratchFolder, options, selection: { cases, captures },
        subject: "retake capture", ...(signal === undefined ? {} : { signal }),
      }),
      threadFolder: this.paths.threadFolder(input.threadId), now: this.now,
    });
  }

  inventory(input: InventoryInput): Promise<InventorySummary> {
    const root = this.paths.repositoryRoot;
    return writeInventory({
      repositoryRoot: root, git: processGit(root), scopeFile: defaultScopeFile, candidateSource: input.candidateSource,
      plan: input.plan.map(plannedCaptures),
      runFolders: input.plan.flatMap((item) => (input.captures[item.name] === undefined ? [] : [input.captures[item.name]!.runFolder])),
      outputFolder: join(this.paths.threadFolder(input.threadId), "inventory"),
    });
  }
}

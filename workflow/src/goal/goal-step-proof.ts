import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { threadBranches } from "../git/thread-source.js";
import { commitPatch } from "../repair/patch.js";
import type { ClusterWidening } from "../widening/cluster-widening.js";
import { readResults } from "../widening/attribution.js";
import { buildErrors } from "./goal-host.js";
import { changedTests, countTests, guardStep, privateLines, testSources } from "./goal-guard.js";
import { brokenGoal, lostQuickTests } from "./guarded-goals.js";
import type { GoalInput, GoalUpdate } from "./goal-service.js";
import type { GoalFeedback, GoalState, GoalStep } from "./goal-state.js";
import { wholePlan } from "./goal-task.js";
import { describeQuickTests, measureQuickTests, noMoreTested } from "./quick-tests.js";
import { runGoalTests } from "./goal-tests.js";
import {
  assessReport,
  describeAssessment,
  noProgress,
  remaining,
} from "./model-assessment.js";
import {
  changedSaves,
  differingSaves,
  isLost,
  runSaves,
  type LostSaves,
  type SavesRun,
} from "./save-proof.js";
import { styleOf } from "./style-report.js";
import { GoalStepBase } from "./goal-step-base.js";
import { adapter } from "../adapter.js";

type BrokenGoal = { readonly goal: string; readonly text: string };

/** The phases of a step that build, test and compare its change. */
export class GoalStepProof extends GoalStepBase {
  /**
   * Builds the step's source beside the accepted one and measures it: the patch rules, the build,
   * the progress and the tests.
   */
  async check(input: GoalInput): Promise<GoalState> {
    const work = this.work(input);
    const { step, goal } = work;
    const { worktrees, host, log, now, repositoryRoot } = this.dependencies;
    const source = join(step.folder, "source");
    const build = join(step.folder, "build");
    const signal = input.signal === undefined ? {} : { signal: input.signal };
    host.stopTests(source);
    worktrees.remove(source);
    rmSync(step.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    // The change stays uncommitted on the accepted commit, which is what a promotion commits.
    worktrees.add(source, threadBranches.widening(input.threadId, step.id, 1), step.start);
    worktrees.restore(source, step.tip!);
    const patch = commitPatch(worktrees, step.start, step.tip, join(step.folder, "patch"));
    writeFileSync(join(step.folder, "change.diff"), patch.text);
    const text = (path: string, side: "before" | "after") => {
      const blob = worktrees.blob(side === "before" ? step.start : step.tip!, path);
      return blob === null ? null : worktrees.read(blob).toString("utf8");
    };
    const testsBefore = testSources(worktrees, step.start, goal.goal);
    const testsAfter = testSources(worktrees, step.tip!, goal.goal);
    const names = (step.keptTests ?? []).map((test) => test.name);
    const change = {
      changedTests: changedTests(names, testsBefore, testsAfter),
      change: { files: patch.files.length, added: patch.added, removed: patch.removed },
      style: styleOf(goal.goal, patch, text),
      after: null,
      breaks: [],
      unchecked: false,
    };
    const refused = guardStep(
      patch,
      goal.goal,
      step.sizeLimit,
      countTests(testsBefore),
      countTests(testsAfter),
    );
    const machine = privateLines(patch.text, [repositoryRoot, homedir(), tmpdir()]);
    if (machine.length > 0)
      refused.push(`the change names a folder of this machine: ${machine.slice(0, 5).join(" ")}`);
    if (refused.length > 0)
      return this.back(work, { source: "patch", text: refused.join("\n"), folders: [] }, change);
    const started = now().getTime();
    const buildLog = join(step.folder, "build.log");
    const status = await host.build({
      label: `goal ${step.id} build`,
      source,
      output: build,
      log: buildLog,
      signal: input.signal ?? new AbortController().signal,
    });
    if (status === 1)
      return this.back(
        work,
        {
          source: "build",
          text: buildErrors(existsSync(buildLog) ? readFileSync(buildLog, "utf8") : ""),
          folders: [],
        },
        change,
      );
    if (status !== 0)
      throw new Error(
        `goal ${step.id}: the build script exited with ${status} (see its output above).`,
      );
    log(`Goal step ${step.id}: built in ${((now().getTime() - started) / 1000).toFixed(0)} s.`);
    // Beside the step's folder, which the next check empties.
    const output = `${step.folder}-model.json`;
    const report = await host.closure({
      label: `goal ${step.id} assessment`,
      app: join(build, "bin"),
      goal: goal.goal,
      output,
      ...signal,
    });
    if (typeof report === "string")
      return this.back(work, { source: "progress", text: report, folders: [] }, change);
    const after = assessReport(goal.goal, step.tip!, report, output);
    log(`Goal step ${step.id}: ${describeAssessment(after)}.`);
    const measured = { ...change, after };
    const problem = noProgress(goal.assessment!, after, step.plan!.preparatory);
    if (problem !== null)
      return this.back(work, { source: "progress", text: problem, folders: [] }, measured);
    const broken = await this.brokenGoals(input, step);
    if (broken.length > 0) return this.breaks(work, broken, measured);
    const tested = await this.tests(input, step, false);
    if ("failed" in tested) return this.back(work, tested.failed, measured);
    const lost = await this.lostTests(input, step);
    if (lost.length > 0) return this.breaks(work, lost, measured);
    const quickTests = await measureQuickTests(host, goal.goal, {
      label: `goal ${step.id}`,
      source,
      app: join(build, "bin"),
      folder: join(step.folder, "tests"),
      ...signal,
    });
    if (quickTests !== null)
      log(`Goal step ${step.id}: ${describeQuickTests(goal.goal, quickTests)}.`);
    const kept = { ...measured, quickTests };
    // With no use left, what is missing are tests, unless an audit found something else.
    const isForTests = remaining(goal.assessment!) === 0 && goal.audit === null;
    const still = isForTests ? noMoreTested(goal.quickTests, quickTests) : null;
    return still === null
      ? this.next(work, { ...kept, feedback: null, testCounts: tested.counts }, "review")
      : this.back(work, { source: "progress", text: still, folders: [] }, kept);
  }

  private breaks(
    work: Parameters<GoalStepProof["back"]>[0],
    broken: readonly BrokenGoal[],
    changes: Partial<GoalStep>,
  ) {
    const text = broken.map((item) => item.text).join("\n");
    const breaks = broken.map((item) => item.goal);
    return this.back(work, { source: "guard", text, folders: [] }, { ...changes, breaks });
  }

  /** The met goals whose quick tests run too little with the step. */
  private async lostTests(input: GoalInput, step: GoalStep): Promise<BrokenGoal[]> {
    const { host, guarded } = this.dependencies;
    const lost = [];
    for (const met of guarded()) {
      if (met.name === input.goal.goal.name) continue;
      const tests = await measureQuickTests(host, met, {
        label: `goal ${step.id} keeps ${met.name}`,
        source: join(step.folder, "source"),
        app: join(step.folder, "build", "bin"),
        folder: join(step.folder, "tests"),
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      });
      const text = lostQuickTests(met, tests);
      if (text !== null) lost.push({ goal: met.name, text });
    }
    return lost;
  }

  /** The met goals that the step's build breaks, each with what breaks it. */
  private async brokenGoals(input: GoalInput, step: GoalStep): Promise<BrokenGoal[]> {
    const { host, guarded } = this.dependencies;
    const broken = [];
    for (const met of guarded()) {
      if (met.name === input.goal.goal.name) continue;
      const report = await host.closure({
        label: `goal ${step.id} keeps ${met.name}`,
        app: join(step.folder, "build", "bin"),
        goal: met,
        output: `${step.folder}-${met.name}.json`,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      });
      const text =
        typeof report === "string"
          ? `The goal ${met.name} was met, and now ${report}`
          : brokenGoal(met, report);
      if (text !== null) broken.push({ goal: met.name, text });
    }
    return broken;
  }

  /** The goal's test projects that need the desktop, or those that do not, on the step's source. */
  private tests(input: GoalInput, step: GoalStep, desktop: boolean) {
    return runGoalTests(this.dependencies, input, {
      label: `goal ${step.id} ${desktop ? "window tests" : "tests"}`,
      source: join(step.folder, "source"),
      folder: join(step.folder, "tests"),
      desktop,
      before: input.goal.testBaseline ?? {},
      required: [...(step.keptTests ?? []), ...wholePlan(step.plan!).tests],
    });
  }

  /**
   * Runs what needs the desktop before the long comparison: the tests with real windows and the
   * saved characters.
   */
  async prove(input: GoalInput): Promise<GoalUpdate> {
    const work = this.work(input);
    const { step, goal } = work;
    const tested = await this.tests(input, step, true);
    if ("failed" in tested) return { goal: this.back(work, tested.failed) };
    const testCounts = { ...step.testCounts, ...tested.counts };
    const compared = await this.saves(input, step);
    const { baseline } = compared;
    const withBaseline = { ...work, goal: { ...goal, savesBaseline: baseline } };
    if (compared.kind === "lost")
      return { goal: this.reject(withBaseline, "saves", compared.reason, {}, true) };
    if (compared.kind === "differ") return { goal: this.back(withBaseline, compared.feedback) };
    const widening: ClusterWidening = {
      clusterId: step.id,
      attempt: 1,
      recordId: step.devRecord!,
      archive: step.folder,
      folder: step.folder,
      scope: { cases: step.plan!.cases, captures: [] },
      targets: [],
      status: "widening",
      build: { status: 0, durationMs: 0 },
      levels: [],
      rejection: null,
      commit: null,
      goal: {
        name: goal.goal.name,
        title: step.plan!.title,
        summary: step.summary!,
        commit: step.tip!,
      },
    };
    return {
      goal: this.next(withBaseline, { savesRun: compared.run, testCounts }, "widen"),
      widenings: { [step.id]: widening },
    };
  }

  private async saves(
    input: GoalInput,
    step: GoalStep,
  ): Promise<
    { readonly baseline: GoalState["savesBaseline"] } & (
      | { readonly kind: "same"; readonly run: string }
      | { readonly kind: "differ"; readonly feedback: GoalFeedback }
      | { readonly kind: "lost"; readonly reason: string }
    )
  > {
    let baseline = input.goal.savesBaseline;
    const run = await this.savesRun(
      input,
      `goal ${step.id} saves`,
      step.folder,
      join(step.folder, "build", "bin"),
    );
    if (isLost(run)) {
      const text =
        "Saving and opening the test characters failed with the changed " +
        `app:\n${run.reasons.join("\n").slice(0, 8000)}`;
      const lost = {
        baseline,
        kind: "lost" as const,
        reason: `the characters could not be saved: ${run.reasons.join("; ").slice(0, 2000)}`,
      };
      if (!run.candidateOnly) return lost;
      // An accepted build that fails too says that it is not this step's doing.
      const before = await this.savesBaseline(input, step);
      if (isLost(before)) return lost;
      return {
        baseline: before,
        kind: "differ",
        feedback: { source: "saves", text, folders: [run.runFolder] },
      };
    }
    let differing = differingSaves(run);
    if (differing.length > 0) {
      // What the accepted build saves otherwise than the released app too is not this step's doing.
      const before = await this.savesBaseline(input, step);
      if (isLost(before))
        return {
          baseline,
          kind: "lost",
          reason: `the accepted build saved no baseline: ${before.reasons.join("; ").slice(0, 2000)}`,
        };
      baseline = before;
      const changed = changedSaves(
        run,
        { runFolder: baseline.run, cases: run.cases },
        differing.map((item) => item.name),
      );
      differing = differing.filter((item) => changed.includes(item.name));
    }
    if (differing.length === 0) return { baseline, kind: "same", run: run.runFolder };
    const text = `The changed app saves characters otherwise than before:\n${differing
      .map((item) => `${item.name}: ${item.text}`)
      .join("\n\n")
      .slice(0, 8000)}`;
    return {
      baseline,
      kind: "differ",
      feedback: { source: "saves", text, folders: [join(run.runFolder, "characters")] },
    };
  }

  /** The run in which the accepted build saved the characters, made when there is none yet. */
  private async savesBaseline(
    input: GoalInput,
    step: GoalStep,
  ): Promise<{ readonly commit: string; readonly run: string } | LostSaves> {
    const known = input.goal.savesBaseline;
    if (known?.commit === step.start) return known;
    const before = await this.savesRun(
      input,
      `goal ${step.id} saves baseline`,
      `${step.folder}-baseline`,
      join(input.accepted.build!, "bin"),
    );
    return isLost(before) ? before : { commit: step.start, run: before.runFolder };
  }

  /**
   * A saves run, repeated once when it did not run to its end: something else may have disturbed
   * the desktop.
   */
  private async savesRun(
    input: GoalInput,
    label: string,
    folder: string,
    app: string,
  ): Promise<SavesRun | LostSaves> {
    const request = {
      label,
      folder,
      suite: this.dependencies.allCases(input.options.caseFile),
      executable: join(app, adapter.executable),
      options: input.options,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    };
    const first = await runSaves(this.dependencies.host.capture, request);
    return isLost(first)
      ? runSaves(this.dependencies.host.capture, { ...request, label: `${label} again` })
      : first;
  }

  /**
   * The next level of the comparison with the released app; new differences go back to the
   * developer.
   */
  async widen(input: GoalInput): Promise<GoalUpdate> {
    const work = this.work(input);
    const { update, accepted } = await this.dependencies.widening.widen(
      this.wideningInput(input, work.step),
    );
    const changed = {
      widenings: { [work.step.id]: update },
      ...(accepted === null ? {} : { accepted }),
    };
    if (update.status === "verified")
      return { ...changed, goal: { ...work.goal, next: "promote" } };
    if (update.status !== "failed") return { ...changed, goal: work.goal };
    if (update.rejection?.executionFailure === true) {
      return { ...changed, goal: this.reject(work, "screens", update.rejection.reason, {}, true) };
    }
    return {
      ...changed,
      goal: this.back(
        work,
        this.screens(update.levels?.at(-1), update.rejection?.reason ?? "screens differ"),
      ),
    };
  }

  private screens(
    level: ClusterWidening["levels"][number] | undefined,
    reason: string,
  ): GoalFeedback {
    if (level?.run == null) return { source: "screens", text: reason, folders: [] };
    const { runFolder } = level.run;
    const rows = readResults(runFolder).results;
    const text = level.findings
      .filter(
        (finding) => finding.attribution === "introduced" || finding.attribution === "changed",
      )
      .slice(0, 20)
      .map((finding) => {
        const row = rows.find(
          (item) => item.case === finding.case && item.capture === finding.capture,
        );
        const images = [
          ["released", row?.canonicalCapture],
          ["changed", row?.candidateCapture],
        ]
          .filter(([, path]) => path !== undefined)
          .map(([side, path]) => `${side}: ${join(runFolder, path!)}`);
        return `${finding.case}/${finding.capture}: ${finding.detail} ${images.join(", ")}`;
      });
    return {
      source: "screens",
      folders: [join(runFolder, "captures")],
      text: [
        "Screens of the changed app differ from the released one, and did not before. Look " +
          "at the images:",
        ...text,
        reason.slice(0, 2000),
      ].join("\n"),
    };
  }
}

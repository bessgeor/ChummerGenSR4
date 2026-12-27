import { deepStrictEqual, equal, match, ok, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { adapter } from "../src/adapter.js";
import { processBranchGit } from "../src/git/branch-git.js";
import { Worktrees } from "../src/git/worktrees.js";
import { CoverageGoalSchema, type CoverageGoal, type SourceGoal } from "../src/goal/goal-file.js";
import type { CoverageOutcome } from "../src/coverage/coverage-report.js";
import { listRecords } from "../src/evals/eval-record.js";
import { goalHistory, tunedSize } from "../src/goal/goal-history.js";
import {
  goalJobInputPath,
  goalPrompt,
  keptPaths,
  type GoalJobInput,
} from "../src/goal/goal-job-input.js";
import type { GoalDocument } from "../src/goal/goal-report.js";
import type { GoalOutcome } from "../src/loop/outcome.js";
import type { GoalOptions } from "../src/options/run-options.js";
import { sha256Text } from "../src/steps/fingerprint.js";
import { repository, scratch } from "./diagnosis-fixtures.js";
import {
  diagnosisHarness,
  FakeAgents,
  twoClusters,
  type HarnessOptions,
} from "./diagnosis-harness.js";
import {
  fixtureGoal,
  changed,
  FakeGoalHost,
  goalOptions,
  goalPlan,
  goalReply,
  passedTests,
  revise,
  type GoalReplies,
  type GoalScript,
  testedGoal,
} from "./goal-fixtures.js";
import { FakeRepairHost } from "./repair-fixtures.js";
import { FakeWideningHost, type WideningScript } from "./widening-fixtures.js";

function git(root: string, ...args: string[]): string {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

type Scenario = {
  readonly replies?: GoalReplies;
  readonly script?: GoalScript;
  readonly widening?: WideningScript;
  readonly options?: Partial<GoalOptions>;
  readonly harness?: Partial<HarnessOptions>;
  /** The goals that were met before. */
  readonly guarded?: readonly SourceGoal[];
  /** The coverage goal the goal waits for, and whether the cases meet it. */
  readonly coverage?: { readonly goal: CoverageGoal; readonly outcome: CoverageOutcome };
  /** The met coverage goal, and why the build is not like the original, or null when it is. */
  readonly comparison?: { readonly goal: CoverageGoal; readonly held: string | null };
};

/**
 * A thread with a goal whose only cluster its retake dropped, over a repository without
 * uncommitted changes.
 */
function goalHarness(scenario: Scenario = {}) {
  const sources = repository();
  git(sources, "add", "-A");
  git(sources, "commit", "-q", "-m", "clean");
  const agents = new FakeAgents(goalReply(scenario.replies));
  const run = diagnosisHarness({
    spots: twoClusters.slice(0, 1),
    retakeDrops: ["d-0000000000000100"],
    repository: sources,
    agents,
    repair: { deadlineMinutes: 60, host: (root) => new FakeRepairHost(root) },
    widening: { host: (root, names) => new FakeWideningHost(root, names, scenario.widening) },
    goal: {
      guarded: scenario.guarded ?? [],
      options: {
        ...goalOptions,
        ...scenario.options,
        ...(scenario.coverage === undefined ? {} : { coverage: scenario.coverage.goal }),
        ...(scenario.comparison === undefined ? {} : { comparison: scenario.comparison.goal }),
      },
      coverage: {
        measure: async () => scenario.coverage!.outcome,
        compare: async () => scenario.comparison!.held,
      },
      host: (widening, folder) => new FakeGoalHost(widening, folder, scenario.script),
    },
    ...scenario.harness,
  });
  const document = (name: string) =>
    JSON.parse(readFileSync(join(run.root, "threads", run.threadId(), name), "utf8")) as unknown;
  return {
    ...run,
    sources,
    kinds: () => agents.calls.map((call) => call.kind),
    goal: () => document("goal.json") as GoalDocument,
    document,
    head: () => git(sources, "rev-parse", "HEAD").trim(),
  };
}

test("a step is planned, challenged, written, checked, reviewed, proven and merged, and the next assessment meets the goal", async () => {
  const run = goalHarness({ options: { steps: 2 } });
  const before = run.head();
  // The captured screens of the thread differ (a dropped cluster), so it exits with 1.
  equal(await run.start(), 1, run.lines.join("\n"));
  deepStrictEqual(run.kinds(), [
    "goal-plan",
    "goal-challenge",
    "goal-dev",
    "goal-review",
    "goal-audit",
  ]);

  const goal = run.goal();
  equal(goal.status, "met");
  deepStrictEqual([goal.before!.uses, goal.before!.onTarget], [1, false]);
  deepStrictEqual([goal.after!.uses, goal.after!.onTarget], [0, true]);
  const met = readFileSync(join(run.root, "goals", "plain-model-met.json"), "utf8");
  equal((JSON.parse(met) as { thread: string }).thread, run.threadId());
  const [step] = goal.steps;
  deepStrictEqual(
    [step!.id, step!.outcome, step!.before, step!.after, step!.rounds, step!.savesCompared],
    ["goal-1", "promoted", 1, 0, 1, true],
  );
  deepStrictEqual(
    run.goalHost!.tests.map((item) => [item.project, item.desktop]),
    // Once on the accepted source, before the first step, then on the change.
    [
      ["tests/Unit.csproj", false],
      ["tests/Windows.csproj", true],
      ["tests/Unit.csproj", false],
      ["tests/Windows.csproj", true],
    ],
  );
  equal(run.goalHost!.saves.length, 1);

  // It is merged into the branch the thread started on, with the step's own words.
  const message = git(run.sources, "log", "-1", "--format=%B", "HEAD^2");
  match(message, /^Load the model outside of it\n/);
  match(message, /\nGoal: plain-model\nGoal-Step: goal-1\n/);
  equal(git(run.sources, "rev-parse", "HEAD^1").trim(), before);
  match(
    git(run.sources, "log", "-1", "--format=%s"),
    /^Merge step toward plain-model: Load the model/,
  );
  match(git(run.sources, "show", "HEAD:Core/XmlManager.cs"), /netstandard/);
  const outcome = run.document("outcome.json") as {
    goal: unknown;
    measures: { modelMilliseconds: number };
  };
  deepStrictEqual(outcome.goal, {
    name: "plain-model",
    status: "met",
    reason: "It holds.",
    leftBefore: 1,
    leftAfter: 0,
    promoted: ["goal-1"],
    unmerged: {},
    rejected: [],
  });
  equal(outcome.measures.modelMilliseconds, 5000);

  // Every job of the step has its label, and the step is part of the goal's history.
  const records = await listRecords(run.store);
  deepStrictEqual(
    records
      .filter((record) => record.labels.goal !== null && record.goal === "plain-model")
      .map((record) => [record.jobKind, record.labels.goal!.outcome])
      .sort(),
    [
      ["goal-challenge", "promoted"],
      ["goal-dev", "promoted"],
      ["goal-plan", "promoted"],
      ["goal-review", "promoted"],
    ],
  );
  equal(
    records.find((record) => record.jobKind === "goal-dev")!.labels.widening!.outcome,
    "promoted",
  );
  const [entry] = await goalHistory(run.store, "plain-model");
  deepStrictEqual(
    [entry!.outcome, entry!.leftBefore, entry!.leftAfter, entry!.rounds],
    ["promoted", 1, 0, 1],
  );
  ok(
    run.lines.some((line) => /^Goal plain-model: MET/.test(line)),
    run.lines.join("\n"),
  );
  equal(existsSync(join(run.root, "threads", run.threadId(), "goal", "goal-1", "source")), false);
});

test("what every job of a goal saw is kept, and its prompt can be made again from it", async () => {
  const run = goalHarness({
    replies: {
      "goal-dev": (call, attempt) =>
        changed({ "Core/XmlManager.cs": `class Manager${attempt} { /* netstandard */ }\r\n` })(call),
      "goal-review": (_, attempt) => ({
        answer: attempt === 1 ? revise("Name it better.") : { ...revise(), verdict: "approve" },
      }),
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const records = (await listRecords(run.store)).filter((item) => item.jobKind.startsWith("goal-"));
  equal(records.length, 7);
  const folder = join(run.root, "threads", run.threadId(), "goal");
  for (const { recordId, jobKind } of records) {
    const path = goalJobInputPath(folder, run.threadId(), recordId);
    const kept = JSON.parse(readFileSync(path, "utf8")) as GoalJobInput;
    deepStrictEqual([kept.recordId, kept.asked.kind], [recordId, jobKind]);
    equal(sha256Text(goalPrompt(kept.asked, kept.context, keptPaths)), kept.promptSha256);
    // The job's source is still there although its step ended.
    equal(git(run.sources, "cat-file", "-t", kept.commit).trim(), "commit");
  }
  // The second review saw the change as it was then, with the first one's findings.
  const second = records.filter((item) => item.jobKind === "goal-review").at(-1)!;
  const path = goalJobInputPath(folder, run.threadId(), second.recordId);
  const { asked, context } = JSON.parse(readFileSync(path, "utf8")) as GoalJobInput;
  const prompt = goalPrompt(asked, context, keptPaths);
  match(prompt, /Name it better\./);
  ok(prompt.includes(context["change.diff"]!));
});

test("what a check finds goes back to the developer, who gets the reasons, and the change is checked again", async () => {
  let builds = 0;
  const good = "class Manager { /* netstandard */ }\r\n";
  const run = goalHarness({
    options: { rounds: 6 },
    replies: {
      "goal-dev": (call, attempt) =>
        changed(
          attempt === 1
            ? { "Core/XmlManager.cs": good, "README.md": "Not mine to change." }
            : { "Core/XmlManager.cs": `${good}// ${attempt}\r\n`, "README.md": "readme" },
        )(call),
      "goal-review": (_call, attempt) => ({
        answer:
          attempt === 1
            ? revise("The loader is public.")
            : { verdict: "approve", summary: "Good.", findings: [] },
      }),
    },
    script: {
      test: (request, n) =>
        n === 3
          ? { passed: false, stage: "tests", failures: ["LoadsSkills: expected 3"] }
          : undefined,
      saved: (_n, label) => (label.includes("baseline") ? "<character/>" : undefined),
    },
    widening: {
      build: (request) => (request.label === "goal goal-1 build" && builds++ === 0 ? 1 : 0),
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const prompts = run.agents.calls
    .filter((call) => call.kind === "goal-dev")
    .map((call) => call.prompt);
  equal(prompts.length, 5);
  match(prompts[1]!, /README\.md is outside/);
  match(prompts[2]!, /build of/);
  match(prompts[3]!, /LoadsSkills: expected 3/);
  match(prompts[4]!, /The loader is public\./);
  deepStrictEqual(
    run.goal().steps.map((step) => [step.outcome, step.rounds]),
    [["promoted", 5]],
  );
});

test("new differences on screens and in saved characters go back to the developer; old ones do not", async () => {
  let developed = 0;
  const run = goalHarness({
    options: { rounds: 4 },
    replies: {
      "goal-dev": (call, attempt) => {
        developed = attempt;
        return changed({
          "Core/XmlManager.cs": `class Manager { /* netstandard ${attempt} */ }\r\n`,
        })(call);
      },
    },
    script: {
      // The first change saves another file than the accepted build; the later ones save what
      // that one saved.
      saved: (n) => (n === 1 ? "<character><new/></character>" : "<character><old/></character>"),
    },
    widening: {
      observe: (_request, caseName, capture, baseline) =>
        !baseline && developed === 2 && caseName === "build-alpha" && capture === "common"
          ? { passed: false, candidate: [1, 2, 3] }
          : undefined,
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const rounds = run.agents.calls.filter((call) => call.kind === "goal-dev");
  equal(rounds.length, 3, run.lines.join("\n"));
  match(rounds[1]!.prompt, /saves characters otherwise/);
  match(rounds[2]!.prompt, /differ from the released one/);
  ok(rounds[2]!.workspace.readOnly.length > 1, "the developer may look at the captures");
  equal(run.goal().steps[0]!.outcome, "promoted");
});

test("a step that ran out of rounds is given up, leaves the branch as it was, and does not fail the thread", async () => {
  const run = goalHarness({
    options: { rounds: 2 },
    replies: {
      "goal-dev": (call, attempt) =>
        changed({ "Core/XmlManager.cs": `class XmlManager { int a${attempt}; }\r\n` })(call),
    },
  });
  const before = run.head();
  equal(await run.start(), 1, run.lines.join("\n"));
  const goal = run.goal();
  equal(goal.status, "unmet");
  const [step] = goal.steps;
  deepStrictEqual(
    [step!.outcome, step!.stage, step!.rounds, step!.commit],
    ["rejected", "progress", 2, null],
  );
  match(step!.reason!, /still has 1 forbidden uses/);
  equal(run.head(), before);
  equal(run.goalHost!.saves.length, 0);
  const records = await listRecords(run.store);
  ok(records.every((record) => record.labels.goal?.outcome === "rejected"));
});

test("a goal is not met while the audit finds what the measure cannot see", async () => {
  const run = goalHarness({
    options: { steps: 1 },
    replies: {
      "goal-audit": () => ({ answer: revise("Core/XmlManager.cs builds markup from strings.") }),
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const goal = run.goal();
  deepStrictEqual(
    [goal.status, goal.after!.uses, goal.audit],
    ["unmet", 0, ["Core/XmlManager.cs builds markup from strings."]],
  );
});

test("a plan that is refused twice ends its step, and a planner without a task ends the goal's work", async () => {
  const refused = goalHarness({
    replies: { "goal-challenge": () => ({ answer: revise("It hides the XML.") }) },
  });
  equal(await refused.start(), 1, refused.lines.join("\n"));
  deepStrictEqual(refused.kinds(), ["goal-plan", "goal-challenge", "goal-plan", "goal-challenge"]);
  match(refused.agents.calls[2]!.prompt, /It hides the XML\./);
  match(refused.goal().steps[0]!.reason!, /refused 2 times/);

  const stuck = goalHarness({
    options: { steps: 3 },
    replies: {
      "goal-plan": () => ({
        answer: goalPlan({ outcome: "stuck", reason: "Nothing is left to split." }),
      }),
    },
  });
  equal(await stuck.start(), 1, stuck.lines.join("\n"));
  deepStrictEqual(stuck.kinds(), ["goal-plan"]);
  match(stuck.goal().reason, /no next step was found: Nothing is left to split\./);
});

test("characters that cannot be saved because of the desktop end the step as an execution failure", async () => {
  const run = goalHarness({ script: { savesStatus: () => 2 } });
  equal(await run.start(), 2, run.lines.join("\n"));
  deepStrictEqual(run.goalHost!.saves, ["goal goal-1 saves", "goal goal-1 saves again"]);
  const [step] = run.goal().steps;
  deepStrictEqual([step!.stage, step!.executionFailure], ["saves", true]);
  // Its jobs are not blamed for it, and the next task stays as large.
  const labels = (await listRecords(run.store)).flatMap((record) => record.labels.goal ?? []);
  deepStrictEqual([...new Set(labels.map((label) => label.executionFailure))], [true]);
  equal(tunedSize(await goalHistory(run.store, "plain-model")), 1600);
});

test("a usage limit waits and repeats only the job it stopped, with what the job left", async () => {
  const run = goalHarness({
    replies: {
      "goal-dev": (call, attempt) => {
        if (attempt > 1) {
          match(
            readFileSync(join(call.workspace.folder, "Core", "XmlManager.cs"), "utf8"),
            /half done/,
          );
          return changed({ "Core/XmlManager.cs": "class Manager { /* netstandard */ }\r\n" })(call);
        }
        changed({ "Core/XmlManager.cs": "class XmlManager { /* half done */ }\r\n" })(call);
        return {
          failure: { kind: "quota_exhausted", message: "limit reached", resetsAt: null } as never,
        };
      },
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  deepStrictEqual(run.kinds(), [
    "goal-plan",
    "goal-challenge",
    "goal-dev",
    "goal-dev",
    "goal-review",
    "goal-audit",
  ]);
  equal(run.sleeps.length, 1);
  deepStrictEqual(
    run.goal().steps.map((step) => [step.outcome, step.rounds]),
    [["promoted", 1]],
  );
});

test("only what was checked and reviewed is accepted, whatever a build or a test writes into the source", async () => {
  let runs = 0;
  const run = goalHarness({
    script: {
      test: (request) => {
        // The window tests of the first round overwrite a tracked file, those of the second add one.
        if (request.desktop && ++runs > 1)
          writeFileSync(join(request.source, runs === 2 ? "README.md" : "left.txt"), "left over");
        return undefined;
      },
    },
    replies: {
      "goal-dev": (call, attempt) =>
        changed({ "Core/XmlManager.cs": `class Manager { /* netstandard ${attempt} */ }\r\n` })(
          call,
        ),
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const rounds = run.agents.calls.filter((call) => call.kind === "goal-dev");
  equal(rounds.length, 2);
  match(rounds[1]!.prompt, /changed files of the source: README\.md/);
  equal(run.goal().steps[0]!.outcome, "promoted");
  equal(git(run.sources, "diff", "--name-only", "HEAD^1", "HEAD").trim(), "Core/XmlManager.cs");
});

test("a step whose tests no longer all run goes back, and tests that fail before any step end the goal's work", async () => {
  const fewer = goalHarness({
    options: { rounds: 1 },
    script: { test: (_request, n) => passedTests(n === 3 ? 2 : 3) },
  });
  equal(await fewer.start(), 1, fewer.lines.join("\n"));
  match(fewer.goal().steps[0]!.reason!, /ran 2 tests, and 3 before the change/);

  const broken = goalHarness({
    script: {
      test: () => ({ passed: false, stage: "tests", failures: ["the language is not en-us"] }),
    },
  });
  equal(await broken.start(), 1, broken.lines.join("\n"));
  deepStrictEqual(broken.kinds(), []);
  match(broken.goal().reason, /fail before any step.*\n.*not en-us/);
});

test("a step without a test its plan names goes back, and a later step has to keep that test", async () => {
  const saves = { project: "tests/Windows.csproj", name: "Windows.Inner+Tests.Saves" };
  const planned = [...goalPlan().tests, saves];
  const run = goalHarness({
    options: { steps: 2, rounds: 2 },
    replies: {
      "goal-plan": (_call, attempt) => ({
        answer: goalPlan({ tests: attempt === 1 ? planned : goalPlan().tests, preparatory: true }),
      }),
      "goal-dev": (_call, attempt) =>
        changed({ "Core/New.cs": `class New${attempt} { }\r\n` })(_call),
    },
    // The first round lacks the test with windows; the second step loses it again.
    script: {
      test: ({ project }, n) =>
        passedTests(3, ...(project === saves.project && n > 4 && n < 7 ? [saves.name] : [])),
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const [first, second] = run.goal().steps;
  deepStrictEqual([first!.outcome, first!.rounds], ["promoted", 2], first!.reason ?? "");
  deepStrictEqual([second!.outcome, second!.stage], ["rejected", "tests"]);
  match(second!.reason!, /Windows\.csproj did not run and pass.*Windows\.Inner\+Tests\.Saves/);
  const prompts = (kind: string) =>
    run.agents.calls.filter((call) => call.kind === kind).map((call) => call.prompt);
  match(prompts("goal-dev")[1]!, /did not run and pass, and the task or an accepted one/);
  for (const prompt of [prompts("goal-plan")[1]!, prompts("goal-dev")[2]!])
    match(prompt, /have to stay and to pass under their names: .*Windows\.Inner\+Tests\.Saves/);
  const task = readFileSync(join(run.root, "threads", run.threadId(), "goal", "goal-1-task.md"));
  match(task.toString(), /^---\nid: T001\ntitle: "Load the model outside of it"\n/);
  ok(prompts("goal-review")[0]!.includes(task.toString()));
  const [entry] = await goalHistory(run.store, "plain-model");
  deepStrictEqual(entry!.tests, planned);
});

test("a source with edits the branch lacks ends the goal before any work, since no step could be merged", async () => {
  const sources = repository();
  git(sources, "add", "-A");
  git(sources, "commit", "-q", "-m", "clean");
  writeFileSync(join(sources, "Core", "Edited.cs"), "class Edited { }\r\n");
  const run = goalHarness({ harness: { repository: sources } });
  equal(await run.start(), 1, run.lines.join("\n"));
  deepStrictEqual([run.kinds(), run.goalHost!.tests.length], [[], 0]);
  match(run.goal().reason, /no step could be merged: Core\/Edited\.cs had edits/);
});

test("a step that was accepted and could not be merged leaves the goal unmet, also in its history", async () => {
  const run = goalHarness({
    replies: {
      // The branch gains another change of the same file while the step is written.
      "goal-dev": (call) => {
        writeFileSync(join(run.sources, "Core", "XmlManager.cs"), "class Other { }\r\n");
        git(run.sources, "commit", "-q", "-am", "somebody's change");
        return changed({ "Core/XmlManager.cs": "class Manager { /* netstandard */ }\r\n" })(call);
      },
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  equal(run.goal().status, "met");
  const { goal } = run.document("outcome.json") as { goal: GoalOutcome };
  deepStrictEqual(
    [goal.status, goal.promoted, Object.keys(goal.unmerged), goal.leftAfter],
    ["unmet", [], ["goal-1"], goal.leftBefore],
  );
  equal(existsSync(join(run.root, "goals")), false);
  match(goal.reason!, /goal-1 was not merged: the rebase .* conflicts in Core\/XmlManager\.cs/);
  const [entry] = await goalHistory(run.store, "plain-model");
  deepStrictEqual([entry!.outcome, entry!.stage], ["rejected", "promote"]);
});

test("a repository or a person's worktree is never removed to free a step's branch", () => {
  const sources = repository();
  const worktrees = new Worktrees(processBranchGit(sources), sources);
  git(sources, "switch", "-q", "-c", "workflow/wf-1/goal/goal-1");
  const none = () => false;
  throws(() => worktrees.removeLeft("workflow/wf-1/goal/goal-1", none), /Switch that folder/);
  throws(() => worktrees.removeLeft("workflow/wf-1/goal/goal-1", () => true), /is a repository/);
  ok(existsSync(join(sources, ".git", "HEAD")) && existsSync(join(sources, "Core")));
  const person = join(scratch("workflow-goal-person-"), "source");
  git(sources, "worktree", "add", "-q", "-b", "mine", person);
  throws(() => worktrees.removeLeft("mine", none), /Switch that folder/);
  ok(existsSync(person));
});

test("a developer that is stopped keeps the findings it was to answer, and what it left is checked", async () => {
  const run = goalHarness({
    options: { rounds: 4 },
    replies: {
      "goal-dev": (call, attempt) => {
        if (attempt === 3) return changed({})(call);
        const reply = changed({
          "Core/XmlManager.cs": `class Manager { /* netstandard ${attempt} */ }\r\n`,
        })(call);
        return attempt === 2
          ? { failure: { kind: "timeout", message: "90 minutes are over" } as never }
          : reply;
      },
    },
    script: { saved: (n) => (n === 1 ? "<character><new/></character>" : undefined) },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const rounds = run.agents.calls.filter((call) => call.kind === "goal-dev");
  match(rounds[2]!.prompt, /saves characters otherwise/);
  match(rounds[2]!.prompt, /90 minutes are over/);
  deepStrictEqual(
    run.goal().steps.map((step) => [step.outcome, step.rounds]),
    [["promoted", 3]],
  );
});

test("a worktree that a killed developer left does not stop the next one", async () => {
  const run = goalHarness({
    replies: {
      "goal-plan": (_call) => {
        const left = join(scratch("workflow-goal-left-"), "source");
        const branch = `workflow/${run.threadId()}/goal/goal-1`;
        git(run.sources, "worktree", "add", "-q", "-b", branch, left);
        return { answer: goalPlan() };
      },
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  equal(run.goal().steps[0]!.outcome, "promoted");
});

test("a build that failed to save a character before the step too is not the step's doing", async () => {
  const run = goalHarness({ script: { savesStatus: () => 2, lostSide: "candidate" } });
  equal(await run.start(), 2, run.lines.join("\n"));
  equal(run.kinds().filter((kind) => kind === "goal-dev").length, 1);
  equal(run.goal().steps[0]!.executionFailure, true);
});

const coverageGoal = () =>
  CoverageGoalSchema.parse(
    JSON.parse(readFileSync(new URL("../goals/coverage.json", import.meta.url), "utf8")),
  );

test("a thread that only covers builds nothing, fixes nothing and takes no step, also when it meets the coverage goal", async () => {
  const measure = { covered: 1, total: 3, atLeast: 50 };
  const measures = {
    controls: measure,
    actions: measure,
    messages: measure,
    methods: measure,
    characters: measure,
  };
  const goal = coverageGoal();
  const held: CoverageOutcome = { goal: "coverage", met: false, measures };
  // Nothing drops the cluster here: a retake or a diagnosis of it would show in the calls.
  const run = goalHarness({ coverage: { goal, outcome: held }, harness: { retakeDrops: [] } });
  equal(await run.start(), 1, run.lines.join("\n"));
  deepStrictEqual(run.kinds(), []);
  equal(run.goalHost!.prepared, 0);
  equal(run.goal().status, "unmet");
  match(run.goal().reason, /^held until the goal coverage is met: controls 1 of 3 \(33\.3%, needs/);
  deepStrictEqual((run.document("outcome.json") as { goal: GoalOutcome }).goal.coverage, held);
  match(run.lines.join("\n"), /Goal coverage: not met yet; controls 1 of 3/);

  const met = goalHarness({ coverage: { goal, outcome: { ...held, met: true } } });
  equal(await met.start(), 1, met.lines.join("\n"));
  deepStrictEqual([met.kinds(), met.goal().steps], [[], []]);
  equal(met.goal().coverage!.met, true);
  match(met.goal().reason, /^the goal coverage is met: the next thread compares the build/);
});

test("a step that breaks a met goal goes back, and one that cannot do without ends with that goal's name", async () => {
  const { measure } = fixtureGoal;
  const drawn: SourceGoal = {
    ...fixtureGoal,
    name: "no-drawing",
    measure: { ...measure, forbiddenNamespaces: ["System.Drawing"], targetFramework: ".NET" },
  };
  const manager = (text: string) =>
    changed({ "Core/XmlManager.cs": `class Manager { /* netstandard */ }\r\n// ${text}\r\n` });
  const run = goalHarness({
    guarded: [drawn, fixtureGoal],
    replies: { "goal-dev": (call, attempt) => manager(attempt === 1 ? "Drawing" : "plain")(call) },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  deepStrictEqual([run.goal().steps[0]!.outcome, run.goal().steps[0]!.rounds], ["promoted", 2]);
  equal("breaks" in run.goal().steps[0]!, false);
  const [, second] = run.agents.calls.filter((call) => call.kind === "goal-dev");
  match(second!.prompt, /no-drawing was met, and this change breaks it/);
  // The goal that is worked on is measured by its progress alone.
  const labels = run.goalHost!.closures.filter((label) => label.includes("keeps"));
  deepStrictEqual([...new Set(labels)], ["goal goal-1 keeps no-drawing"]);

  const never = goalHarness({
    guarded: [drawn],
    replies: { "goal-dev": (call, attempt) => manager(`Drawing ${attempt}`)(call) },
  });
  equal(await never.start(), 1, never.lines.join("\n"));
  const [step] = never.goal().steps;
  deepStrictEqual([step!.outcome, step!.stage, step!.breaks], ["rejected", "guard", ["no-drawing"]]);
  const outcome = never.document("outcome.json") as { goal: GoalOutcome };
  deepStrictEqual(outcome.goal.breaks, ["no-drawing"]);
});

test("a goal of discoveries is met when the cases cover all of it, and takes no step", async () => {
  const goal = coverageGoal();
  const measure = { covered: 3, total: 3, atLeast: 100 };
  const measures = { controls: measure, actions: measure, messages: measure, methods: measure, characters: measure };
  const run = goalHarness({ options: { file: goal }, coverage: { goal, outcome: { goal: "coverage", met: true, measures } } });
  equal(await run.start(), 1, run.lines.join("\n"));
  const { status, steps, areas, reason } = run.goal();
  deepStrictEqual([run.kinds(), status, steps, areas], [[], "met", [], []]);
  equal(reason, "the cases cover all it asks for");
  equal(existsSync(join(run.root, "goals", "coverage-met.json")), false, "the measure records it");
});

test("a goal takes no step before the build does what the original did in every case", async () => {
  const goal = coverageGoal();
  const run = goalHarness({ comparison: { goal, held: "held until: 1 of 9 cases differ" } });
  equal(await run.start(), 1, run.lines.join("\n"));
  deepStrictEqual([run.kinds(), run.goal().steps], [[], []]);
  equal(run.goal().reason, "held until: 1 of 9 cases differ");
  const alike = goalHarness({ comparison: { goal, held: null } });
  equal(await alike.start(), 1, alike.lines.join("\n"));
  equal(alike.goal().steps[0]!.outcome, "promoted");
});

test("a thread without a goal never enters the stage", async () => {
  const without = diagnosisHarness({
    spots: twoClusters.slice(0, 1),
    retakeDrops: ["d-0000000000000100"],
  });
  equal(await without.start(), 1);
  equal((await without.state(without.threadId())).goalWork, null);
});

test("a step that takes quick tests from a met goal goes back with the methods they no longer run", async () => {
  let rounds = 0;
  const kept: SourceGoal = { ...testedGoal, name: "tested" };
  const run = goalHarness({
    options: { file: fixtureGoal, steps: 1, rounds: 2 },
    guarded: [kept],
    replies: {
      "goal-dev": (call, attempt) => {
        rounds = attempt;
        return changed({ "Core/XmlManager.cs": `class Manager${attempt} { /* netstandard */ }\r\n` })(call);
      },
    },
    script: {
      methods: [{ file: "Core.dll", method: "Model.Load(String)", isWindow: false }],
      reached: () => (rounds === 1 ? [] : ["Model.Load(String)"]),
    },
  });
  await run.start();
  const [step] = run.goal().steps;
  deepStrictEqual([step!.outcome, step!.rounds, "breaks" in step!], ["promoted", 2, false], run.lines.join("\n"));
  const [, second] = run.agents.calls.filter((call) => call.kind === "goal-dev");
  match(second!.prompt, /tested was met and is kept by quick tests[^]*Core\.dll: Model\.Load/);
});

test("a goal kept by quick tests is met only once they run what it asks for", async () => {
  const method = (file: string, name: string, isWindow = false) => ({ file, method: name, isWindow });
  let isTested = false;
  const run = goalHarness({
    options: { file: testedGoal, steps: 2, rounds: 2 },
    replies: {
      "goal-dev": (call, attempt) => {
        // The first step removes the XML. The second one's first round adds no test.
        if (attempt === 1)
          return changed({ "Core/XmlManager.cs": "class Manager { /* netstandard */ }\r\n" })(call);
        isTested = attempt === 3;
        return changed({ "tests/New.cs": `class New${attempt} { }\r\n` })(call);
      },
    },
    script: {
      methods: [
        method("Core.dll", "Model.Load(String)"),
        method("Core.dll", "Model.Unused()"),
        method(adapter.executable, "Loader.Read()"),
        method(adapter.executable, "Window.Click()", true),
      ],
      reached: ({ project, instrumented }) => {
        equal(project, "tests/Unit.csproj");
        if (instrumented === "Core.dll") return ["Model.Load(String)"];
        return isTested ? ["Loader.Read()", "Unit.Tests.Reads()"] : [];
      },
    },
  });
  equal(await run.start(), 1, run.lines.join("\n"));
  const goal = run.goal();
  deepStrictEqual(
    goal.steps.map((step) => [step.outcome, step.after, step.rounds]),
    [
      ["promoted", 0, 1],
      ["promoted", 0, 2],
    ],
    run.lines.join("\n"),
  );
  equal(goal.status, "met");
  deepStrictEqual(goal.quickTests, { methods: 2, untested: [] });
  equal(run.kinds().filter((kind) => kind === "goal-audit").length, 1, "only the kept goal is audited");
  equal(run.kinds().at(-1), "goal-audit");
  const prompts = (kind: string) =>
    run.agents.calls.filter((call) => call.kind === kind).map((call) => call.prompt);
  const [first, second] = prompts("goal-plan");
  match(first!, /quick tests keep SC1 true/);
  match(first!, /run 1 of 2 methods \(50 %, 90 % needed\)\. No quick test runs:\n {2}\S+\.exe: Loader/);
  match(first!, /must lower the number of uses/);
  match(second!, /must lower the number of methods that no quick test runs/);
  ok(!`${first}${second}`.includes("Window.Click"));
  match(prompts("goal-dev")[2]!, /No quick test runs 1 methods, and 1 before the change/);
  match(prompts("goal-audit")[0]!, /a test that checks nothing does so, too: tests\/Unit\.csproj/);
  ok(run.lines.some((line) => line.includes("nothing keeps it yet: quick tests run 1 of 2")));
});

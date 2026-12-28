import { deepStrictEqual, equal, match, ok, rejects } from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { JobKind } from "../src/agents/agent-job.js";
import { listRecords, noLabels, type EvalRecord } from "../src/evals/eval-record.js";
import { goalsEndedHere, type GoalEnd } from "../src/goal/goals-here.js";
import { metGoalsFolder, recordBlocked, recordMet } from "../src/goal/met-goal.js";
import type { HarnessSettings } from "../src/harness-settings.js";
import { dueRetro } from "../src/retro/due-retro.js";
import { runRetroCommand, type RetroContext } from "../src/retro/retro-commands.js";
import { allFindings } from "../src/retro/look-back.js";
import { readRetros } from "../src/retro/retro-history.js";
import { runRetro } from "../src/retro/retro-job.js";
import type { RetroOutput } from "../src/retro/retro-schemas.js";
import { recordedGoals } from "../src/retro/run-goals.js";
import { FakeAgents } from "./diagnosis-harness.js";
import { evalContext, record } from "./eval-fixtures.js";
import { fixtureGoal } from "./goal-fixtures.js";

const at = (minute: number) => new Date(Date.UTC(2026, 8, 1, 0, minute)).toISOString();
const name = fixtureGoal.name;

/** A job toward the goal; `step` is what became of the goal step it worked on. */
function job(
  id: string,
  jobKind: JobKind,
  minute: number,
  step?: { readonly merged: boolean; readonly left: number },
  overrides: Partial<EvalRecord> = {},
): EvalRecord {
  const label = step && {
    goal: name,
    outcome: step.merged ? ("promoted" as const) : ("rejected" as const),
    stage: step.merged ? null : ("tests" as const),
    reason: step.merged ? null : "A test fails. ".repeat(30),
    leftBefore: step.left,
    leftAfter: step.left - 3,
    rounds: 1,
    executionFailure: false,
    labelledUtc: at(minute),
  };
  return record({
    recordId: `wf-1/${id}/${jobKind}`,
    threadId: "wf-1",
    jobKind,
    goal: name,
    subject: { kind: "goal-step", id },
    startedUtc: at(minute),
    finishedUtc: at(minute + 1),
    labels: { ...noLabels, goal: label ?? null },
    ...overrides,
  });
}

const records = [
  job("goal-1", "goal-plan", 1, { merged: true, left: 9 }),
  job("goal-1", "goal-dev", 3, { merged: true, left: 9 }),
  job("goal-2", "goal-dev", 5, { merged: false, left: 6 }),
  job("d-1", "repair", 7),
  job("goal-9", "goal-dev", 8, undefined, { goal: "another" }),
];

const answer: RetroOutput = {
  outcome: "findings",
  reason: "The second step was too large.",
  findings: [
    {
      title: "Steps too large",
      problem: "It failed.",
      runs: [{ run: "t2", why: "Its tests fail." }],
      extent: "1 of 3 tasks",
      exit: "tooling-debt",
      proposal: "Split it.",
      success: {
        number: "share",
        field: "step.outcome",
        test: "is",
        value: "rejected",
        better: "lower",
        target: 10,
        why: "A step that is small enough is merged.",
        guard: {
          number: "share",
          field: "wentWrong",
          test: "is",
          value: "true",
          better: "lower",
          limit: 40,
          why: "Work that goes wrong is no gain.",
        },
      },
    },
  ],
};

/** A machine with the goal, whose agents keep the text of what the retro's folder held. */
function machine() {
  const files = new Map<string, string>();
  const agents = new FakeAgents((call) => {
    const { folder } = call.workspace;
    for (const path of readdirSync(folder, { recursive: true }) as string[])
      if (path.includes("."))
        files.set(path.replaceAll("\\", "/"), readFileSync(join(folder, path), "utf8"));
    return { answer };
  });
  const host = evalContext({ agents: () => agents });
  const root = host.paths.repositoryRoot;
  for (const part of ["workflow/src", "parity/src", "workflow/goals"])
    mkdirSync(join(root, part), { recursive: true });
  writeFileSync(join(root, "workflow", "goals", `${name}.json`), JSON.stringify(fixtureGoal));
  const meet = (utc: string) =>
    recordMet(metGoalsFolder(host.paths.workflowFolder), fixtureGoal, "wf-1", new Date(utc));
  return { files, agents, host, meet };
}

const request = {
  topic: `goal:${name}` as const,
  records,
  model: null,
  before: null,
  sourceFolder: null,
};

test("a retro of a goal gets every task of the whole way, and numbers counted by the program", async () => {
  const { files, agents, host, meet } = machine();
  meet(at(20));
  const result = await runRetro(host, request);
  ok(result.ok, JSON.stringify(result));
  const { retro } = result;
  deepStrictEqual([retro.topic, retro.trial, retro.lastUtc, retro.runs], [
    `goal:${name}`,
    false,
    at(20),
    { t1: "wf-1/goal-1", t2: "wf-1/goal-2", t3: "wf-1/d-1" },
  ]);
  const goal = JSON.parse(files.get("goal.json")!);
  deepStrictEqual([goal.name, goal.ended], [name, { outcome: "met", by: [], utc: at(20) }]);
  const totals = JSON.parse(files.get("totals.json")!);
  deepStrictEqual([totals.tasks, totals.byKind["goal-step"].tasks, totals.byKind.fix.tasks], [3, 2, 1]);
  deepStrictEqual([totals.steps.merged, totals.steps.rejected], [1, { tests: 1 }]);
  deepStrictEqual(totals.steps.left, [
    { task: "t1", finishedUtc: at(4), leftBefore: 9, leftAfter: 6 },
  ]);
  const rows = files.get("tasks.jsonl")!.trim().split("\n").map((line) => JSON.parse(line));
  deepStrictEqual(rows.map((row) => [row.task, row.kind, row.jobs, row.step?.outcome ?? null]), [
    ["t1", "goal-step", { "goal-plan": 1, "goal-dev": 1 }, "promoted"],
    ["t2", "goal-step", { "goal-dev": 1 }, "rejected"],
    ["t3", "fix", { repair: 1 }, null],
  ]);
  match(rows[1].step.reason, /\[cut\]$/);
  ok(files.has("tasks/t1/j2-goal-dev/record.json"), [...files.keys()].join("\n"));
  match(agents.calls[0]!.prompt, /the whole way to one goal/);
  const [stored] = await listRecords(host.store);
  deepStrictEqual(stored!.subject, { kind: "goal", id: `goal:${name}` });
});

test("the tasks of later goals show whether a finding about a goal is solved", async () => {
  const { host, meet } = machine();
  meet(at(20));
  const result = await runRetro(host, request);
  ok(result.ok, JSON.stringify(result));
  const ended = Date.parse(result.retro.endedUtc);
  // Five tasks of another goal, the first of which is given up, and one that no goal asked for.
  const later = [1, 2, 3, 4, 5, 6].map((minute) => {
    const utc = new Date(ended + minute * 60_000).toISOString();
    const id = `goal-${minute + 20}`;
    const step = { merged: minute > 1, left: 9 };
    const goal = minute === 6 ? null : "another";
    return job(id, "goal-dev", 1, step, { goal, startedUtc: utc, finishedUtc: utc, threadId: "wf-2" });
  });
  mkdirSync(host.paths.threadFolder("wf-2"), { recursive: true });
  writeFileSync(join(host.paths.threadFolder("wf-2"), "outcome.json"), "{}");
  const now = (known: readonly EvalRecord[]) =>
    allFindings({ paths: host.paths, records: [...records, ...known], now: host.now() })[0]!
      .findings[0]!.now;
  deepStrictEqual(now(later.slice(0, 4)), { state: "waiting", have: 4, over: 5 });
  deepStrictEqual(now(later), { state: "not reached", value: 20 });
});

test("a look at a goal that is still worked on is a trial, and an unknown goal is refused", async () => {
  const { host } = machine();
  const context: RetroContext = {
    records: async () => records,
    ends: () => () => true,
    goals: () => recordedGoals(host.paths),
    openGoals: () => new Set<string>(),
    findings: () => [],
    retros: () => readRetros(host.paths),
    retro: (asked) => runRetro(host, asked),
    settings: () => settings,
    now: host.now,
    log: () => undefined,
  };
  equal(await runRetroCommand(["run", "--goal", name], context), 0);
  deepStrictEqual(readRetros(host.paths).map((retro) => retro.trial), [true]);
  await rejects(runRetroCommand(["run", "--goal", "nothing"], context), /There is no goal/);
  await rejects(runRetroCommand(["run", "--goal", name, "--job", "review"], context), /Give one/);
});

const settings: HarnessSettings = {
  retro: { default: { after: [1], thenEvery: 9 }, jobs: {}, tasks: {} },
};

test("the loop starts the retro of a goal once it ended, once for each end", async () => {
  const { host, meet } = machine();
  const { paths } = host;
  const due = (ended: readonly GoalEnd[] = goalsEndedHere(paths)) =>
    dueRetro(records, () => true, settings, readRetros(paths), host.now(), {
      ended,
      of: recordedGoals(paths),
    });
  equal(due(), "repair");
  recordBlocked(metGoalsFolder(paths.workflowFolder), fixtureGoal, [fixtureGoal], "loop-1", new Date(at(20)));
  deepStrictEqual(goalsEndedHere(paths).map((end) => end.outcome), ["blocked"]);
  equal(due(), `goal:${name}`);
  await runRetro(host, request);
  equal(due(), "repair");
  // It was tried again and met.
  meet(at(30));
  equal(due(), `goal:${name}`);
  await runRetro(host, request);
  equal(due(), "repair");
  const other = { ...goalsEndedHere(paths)[0]!, goal: { ...fixtureGoal, name: "no-jobs" } };
  equal(due([other]), "repair");
});

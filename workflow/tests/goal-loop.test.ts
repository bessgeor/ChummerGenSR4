import { deepStrictEqual, equal, match, ok, throws } from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { GoalState } from "../src/goal/goal-state.js";
import { goalStatus } from "../src/goal/goal-report.js";
import { discovers, discoversWhileHeld, pursuesGoal } from "../src/graph/stages/stage-support.js";
import type { WorkflowStateValue } from "../src/graph/workflow-state.js";
import { decide, goalPatience } from "../src/loop-driver/loop-graph.js";
import { nextGoal } from "../src/loop-driver/goal-order.js";
import type { LoopProgress, ThreadSummary } from "../src/loop-driver/loop-document.js";
import { readGoalEvidence } from "../src/publication/goal-evidence.js";
import { readFixEvidence, describeFix } from "../src/publication/fix-evidence.js";
import { writeJson } from "../src/widening/widening-report.js";
import { scratch } from "./diagnosis-fixtures.js";
import { goalOptions } from "./goal-fixtures.js";

const outcome = (status: 0 | 1 | 2) => ({
  case: "a",
  status,
  runFolder: "r",
  key: "k",
  reusedFrom: null,
});

/** A thread's state after its clusters, whose one case ended with `status`. */
function state(
  change: Partial<WorkflowStateValue> = {},
  status: 0 | 1 | 2 = 1,
): WorkflowStateValue {
  return {
    options: { goal: goalOptions },
    plan: [{ name: "a" }],
    captures: { a: outcome(status) },
    compares: { a: outcome(1) },
    triageSummary: { path: "t", discrepancies: 0, clusters: 0, newClusters: 0, otherFindings: 0 },
    accepted: null,
    goalWork: null,
    ...change,
  } as unknown as WorkflowStateValue;
}

test("a thread works toward its goal once, when its captures ran and no fix changed what they show", () => {
  equal(pursuesGoal(state()), true);
  equal(pursuesGoal(state({}, 2)), false, "an execution failure needs a person first");
  equal(pursuesGoal(state({ captures: {} })), false);
  equal(pursuesGoal(state({ goalWork: {} as GoalState })), false);
  equal(pursuesGoal(state({ options: {} as never })), false);
  equal(pursuesGoal(state({ accepted: { promoted: ["d-1"] } as never })), false);
  equal(pursuesGoal(state({ accepted: { promoted: [] } as never })), true);
});

type Goal = NonNullable<ThreadSummary["goal"]>;
const goal = (change: Partial<Goal> = {}): Goal => ({
  name: "plain-model",
  status: "unmet",
  reason: "the thread took its 3 steps",
  leftBefore: 9,
  leftAfter: 9,
  promoted: [],
  unmerged: {},
  rejected: ["goal-1"],
  ...change,
});

/** A loop whose threads did this for the goal; one that promoted a step merged it. */
function loop(goals: readonly (Goal | null)[], maxRuns: number | null = null, isChosen = false): LoopProgress {
  return {
    schemaVersion: 1,
    loopId: "loop-1",
    startedUtc: "",
    status: "running",
    options: { arguments: [], maxRuns },
    iterations: goals.map((item, index) => ({
      thread: `wf-${index + 1}`,
      ...(isChosen ? { goal: item?.name ?? null } : {}),
      startedUtc: "",
      endedUtc: "",
      exitStatus: 0,
      tuning: { kind: "not_due", count: 0, every: 12 },
      decision: null,
      summary: {
        outcome: "verified_for_scope",
        fixed: [],
        merged: item?.promoted ?? [],
        sourceChanged: (item?.promoted.length ?? 0) > 0,
        admitted: [],
        discovered: false,
        coverage: null,
        goal: item,
      },
    })),
  };
}

test("the loop goes on while its goal is not met, and gives up after threads in a row without an accepted step", () => {
  equal(decide(loop([null])).next, "converged");
  const once = decide(loop([goal()]));
  equal(once.next, "thread");
  match(once.reasons.join(), /NOT met \(9 left\).*1 of 3 threads/);
  equal(decide(loop([goal(), goal()])).next, "thread");
  equal(goalPatience, 3);
  const given = decide(loop([goal(), goal(), goal()]));
  equal(given.next, "converged");
  match(given.reasons.join(), /the goal plain-model is NOT met/);
  // A merged step starts the count again. One that was accepted and not merged does not, and a
  // thread that changed nothing and did not get to the goal counts too: the next would end alike.
  const accepted = goal({ promoted: ["goal-1"], rejected: [] });
  equal(decide(loop([goal(), goal(), accepted, goal(), null])).next, "thread");
  equal(decide(loop([accepted, goal(), null, null])).next, "converged");
  const blocked = goal({ unmerged: { "goal-1": "Core/A.cs holds edits" }, rejected: [] });
  equal(decide(loop([blocked, blocked, blocked])).next, "converged");
  equal(decide(loop([goal(), accepted, goal(), goal(), goal()])).next, "converged");
  equal(decide(loop([goal()], 1)).next, "limit");
  const met = decide(loop([accepted, goal({ status: "met", leftAfter: 0, rejected: [] })]));
  deepStrictEqual([met.next, met.reasons.at(-1)], ["converged", "the goal plain-model is met"]);
});

test("a loop that takes the goals in order leaves one it cannot meet for the next that is ready", () => {
  const ready = ["plain-model", "other"];
  const given = [goal(), goal(), goal()];
  equal(decide(loop(given.slice(1), null, true), ready).next, "thread", "patience is left");
  const leaves = decide(loop(given, null, true), ready);
  deepStrictEqual([leaves.next, leaves.left], ["thread", "plain-model"]);
  match(leaves.reasons.join(), /plain-model is NOT met.*the goal other is ready/);
  const limited = decide(loop(given, 3, true), ready);
  deepStrictEqual([limited.next, limited.left], ["limit", "plain-model"]);
  const alone = decide(loop(given, null, true), ["plain-model"]);
  deepStrictEqual([alone.next, alone.left], ["converged", "plain-model"]);

  // The next goal has the whole patience, and the one that was left is not taken up again.
  const other = goal({ name: "other" });
  const later = (count: number): LoopProgress => {
    const document = loop([...given, ...Array.from({ length: count }, () => other)], null, true);
    return { ...document, iterations: document.iterations.map((item, index) => (index === 2 ? { ...item, decision: leaves } : item)) };
  };
  equal(nextGoal(later(1), ready), "other");
  match(decide(later(1), ready).reasons.join(), /1 of 3 threads/);
  const ended = decide(later(3), ready);
  deepStrictEqual([ended.next, ended.left], ["converged", "other"]);

  // A goal that was met is ready no more, and is not left.
  const met = decide(loop([goal({ status: "met", leftAfter: 0, rejected: [] })], null, true), ["other"]);
  deepStrictEqual([met.next, met.left, met.reasons.at(-1)], ["thread", undefined, "the goal other is ready"]);
  // A loop with --goal, or without one, leaves none.
  equal(decide(loop(given), ready).left, undefined);
});

test("a goal whose steps broke the same met goal in every thread is blocked by it", () => {
  const broke = (...breaks: string[]) => goal({ breaks });
  const ready = ["plain-model", "other"];
  const blocked = decide(loop([broke("a", "b"), broke("a"), broke("a")], null, true), ready);
  deepStrictEqual(blocked.blocked, { goal: "plain-model", by: ["a"] });
  deepStrictEqual([blocked.next, blocked.left], ["thread", "plain-model"]);
  match(blocked.reasons.join(), /its steps would break a, already met: a person has to decide/);
  // A thread without the conflict, or one that merged a step before, says that there is a way.
  equal(decide(loop([broke("a"), goal(), broke("a")], null, true), ready).blocked, undefined);
  equal(decide(loop([broke("a"), broke("a")], null, true), ready).blocked, undefined);
  deepStrictEqual(decide(loop([broke("a"), broke("a"), broke("a")])).blocked?.by, ["a"]);
});

test("a thread whose goal is held discovers although a difference is left", () => {
  const held = { coverage: { met: false } } as unknown as GoalState;
  const options = { goal: goalOptions, discovery: { caseFile: "c", targets: 10 } } as never;
  const triageSummary = {
    path: "t",
    discrepancies: 1,
    clusters: 1,
    newClusters: 1,
    otherFindings: 0,
  };
  const inventorySummary = {} as never;
  const left = { options, triageSummary, inventorySummary, goalWork: held };
  equal(discovers(state(left)), false);
  equal(discoversWhileHeld(state(left)), true);
  equal(discoversWhileHeld(state(left, 2)), false);
  equal(discoversWhileHeld(state({ ...left, accepted: { promoted: ["d-1"] } as never })), false);
  const met = { coverage: { met: true } } as unknown as GoalState;
  equal(discoversWhileHeld(state({ ...left, goalWork: met })), false);
  equal(discoversWhileHeld(state({ ...left, options: { goal: goalOptions } as never })), false);
});

test("while a goal is held the discovery's targets decide whether the loop goes on", () => {
  const measure = { covered: 1, total: 3, atLeast: 50 };
  const measures = {
    controls: measure,
    actions: measure,
    messages: measure,
    methods: measure,
    characters: measure,
  };
  const held = goal({
    reason: "held until the goal coverage is met",
    leftBefore: null,
    leftAfter: null,
    rejected: [],
    coverage: { goal: "coverage", met: false, measures },
  });
  // A thread that did not discover, since it promoted a fix, is followed by one that can.
  equal(decide(loop([held])).next, "thread");
  equal(decide(loop([held, null])).next, "thread");
  const stopped = decide(loop([held, null, null]));
  equal(stopped.next, "converged");
  match(stopped.reasons.join(), /did not discover.*plain-model is held until the goal coverage/);

  const discovering = loop([held]);
  const summary = discovering.iterations[0]!.summary! as {
    -readonly [K in keyof ThreadSummary]: ThreadSummary[K];
  };
  summary.discovered = true;
  summary.coverage = {
    targets: { feasibleUntried: ["frmCreate#a"], tried: [], infeasible: [], covered: [] },
  } as unknown as NonNullable<ThreadSummary["coverage"]>;
  equal(decide(discovering).next, "thread");
  summary.coverage = {
    targets: { feasibleUntried: [], tried: ["frmCreate#a"], infeasible: [], covered: [] },
  } as unknown as NonNullable<ThreadSummary["coverage"]>;
  equal(decide(discovering).next, "converged");

  // Threads that were held are no failed steps of the goal.
  equal(decide(loop([held, held, held, goal()])).next, "thread");
});

test("a lost capture of a step fails the thread, an unmet goal does not", () => {
  const of = (executionFailure: boolean) =>
    ({ status: "unmet", steps: [{ executionFailure }] }) as unknown as GoalState;
  deepStrictEqual(
    [goalStatus(null), goalStatus(undefined), goalStatus(of(false)), goalStatus(of(true))],
    [0, 0, 0, 2],
  );
});

test("a step's evidence comes from goal.json and its comparison, without a repair attempt", async () => {
  const folder = scratch("workflow-goal-evidence-");
  const models = { plan: "planner", challenge: "challenger", develop: "developer", review: null };
  const step = {
    id: "goal-1",
    title: "Load it outside",
    preparatory: false,
    outcome: "promoted",
    stage: null,
    reason: null,
    summary: "Moved.",
    commit: "c1",
    before: 9,
    after: 4,
    change: { files: 2, added: 5, removed: 7 },
    style: {
      longFiles: [{ path: "Core/a.cs", lines: 700, before: 900 }],
      wideLines: [],
      partialTypes: [],
    },
    rounds: 2,
    sizeLimit: 1600,
    records: ["r"],
    models,
    savesCompared: true,
    executionFailure: false,
  };
  const measure = {
    commit: "c",
    uses: 9,
    types: 3,
    targetFramework: ".NETFramework",
    onTarget: false,
  };
  writeJson(join(folder, "goal.json"), {
    threadId: "wf-1",
    goal: "plain-model",
    title: "A plain model",
    areas: ["Core/"],
    status: "unmet",
    reason: "",
    before: measure,
    after: measure,
    audit: null,
    steps: [step],
    modelMilliseconds: 5,
  });
  writeJson(join(folder, "widening.json"), {
    widenings: [
      {
        clusterId: "goal-1",
        status: "promoted",
        archive: join(folder, "nowhere"),
        targets: [],
        goal: { name: "plain-model", title: "Load it outside", summary: "Moved." },
        levels: [
          { level: "suite", cases: ["a", "b"], run: { passed: 8, failed: 0 }, findings: [] },
        ],
      },
    ],
  });
  const evidence = await readFixEvidence(folder, "goal-1", async () => null);
  deepStrictEqual(
    [evidence.claim, evidence.summary, evidence.cases, evidence.compared],
    [null, "Moved.", 2, 8],
  );
  deepStrictEqual(
    evidence.models.map((item) => item.model),
    ["planner", "challenger", "developer", null],
  );
  const body = describeFix("wf-1/goal-1", evidence);
  ok(
    body.includes("made this change") && body.includes("- Core/a.cs has 700 lines (900 before)"),
    body,
  );
  throws(() => readGoalEvidence(folder, "goal-2"), /no promoted step goal-2/);
});

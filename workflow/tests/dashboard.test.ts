import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Annotation, END, Send, START, StateGraph } from "@langchain/langgraph";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { noLabels, putRecord, type EvalRecord } from "../src/evals/eval-record.js";
import { SqliteStore } from "../src/store/sqlite-store.js";
import { bundleClient } from "../src/dashboard/bundle.js";
import { applyControl } from "../src/dashboard/controls.js";
import { listLoops, loopStatus, takeSnapshot, type DashboardSources } from "../src/dashboard/dashboard-data.js";
import { createDashboardServer } from "../src/dashboard/dashboard-server.js";
import { markRunning } from "../src/dashboard/drawing.js";
import { graphSources } from "../src/dashboard/graph-sources.js";
import { GraphReader, type GraphSource } from "../src/dashboard/graphs.js";
import { FileCache } from "../src/dashboard/file-cache.js";
import { servesDashboard } from "../src/dashboard/listen.js";
import type { LearningSources } from "../src/dashboard/learning.js";
import type { LearningView } from "../src/dashboard/learning-view.js";
import { answerlessReader, recordReader, statRecord } from "../src/dashboard/record-cache.js";
import { acquireExclusiveLock, exclusivelyLocked } from "../src/host/exclusive-lock.js";
import {
  appendActivity, controlPath, invokePausable, LanePausedSchema, lanePausedPath, pausable, readControl, readLoopState, setPaused, writeLoopState, type ActivityLine, type LoopState,
} from "../src/loop/loop-control.js";
import { loopPaths, readLoopDocument, writeLoopDocument, type LoopDocument } from "../src/loop-driver/loop-document.js";
import { p80, stageStats, type StatsInput } from "../src/dashboard/stage-stats.js";
import { stageIds as workflowStageIds } from "../src/graph/workflow-graph.js";
import { drawnIds, frameNodes, taskStage, timedStage } from "../src/dashboard/stages.js";
import { stageIds } from "../src/dashboard/snapshot.js";
import { workflowPaths } from "../src/paths.js";
import { writeRetro } from "../src/retro/retro-history.js";
import { scratch } from "./diagnosis-fixtures.js";
import { record } from "./eval-fixtures.js";
import { holdLocks } from "./lock-holder.js";
import { loopId, loopOn, quietSteps, startOf, until, workflowOn } from "./loop-harness.js";

const minute = 60_000;

test("every node of every compiled graph belongs to a stage, and the workflow's stage subgraphs are the dashboard's stages", async () => {
  for (const stage of workflowStageIds) ok((stageIds as readonly string[]).includes(stage), `the dashboard has no stage ${stage}`);
  for (const source of graphSources(scratch("dashboard-graphs-"))) {
    const reader = new GraphReader(source);
    const nodes = await reader.nodes();
    ok(nodes.length > 0, `${source.kind} has nodes`);
    // The loop graph's own nodes start threads and decide between them; only its tuning is a stage.
    if (source.kind === "loop") deepStrictEqual(nodes.filter((node) => taskStage("loop", [], node) !== null), ["tune"]);
    else for (const node of nodes) ok(taskStage(source.kind, [], node) !== null, `${source.kind} node ${node} has no stage`);
    ok(!nodes.some((node) => frameNodes.includes(node)));
    const members = await reader.stageNodes();
    if (source.kind === "workflow") {
      deepStrictEqual(Object.keys(members), [...workflowStageIds]);
      deepStrictEqual(members.start, ["workflow:build"]);
      ok(members.diagnose?.includes("workflow:hypothesize"));
    } else if (source.kind === "loop") {
      deepStrictEqual(members, { tune: ["loop:tune"] });
    } else {
      deepStrictEqual(members, { [source.kind === "discovery" ? "discovery" : "tune"]: nodes.map((node) => `${source.kind}:${node}`) });
    }
    match(await reader.drawing(), /graph TD;/);
    deepStrictEqual(reader.recentThreads(5), [], "a graph without a checkpoint file has no threads, and none is created");
    reader.close();
  }
});

/** A graph whose `repair` stage subgraph sends a capture and a repair, like the workflow's stages; `release` lets the slow task finish. */
function testGraph() {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const State = Annotation.Root({
    plan: Annotation<{ name: string }[]>(), done: Annotation<string[]>({ reducer: (left, right) => [...left, ...right], default: () => [] }),
  });
  const stage = () => new StateGraph(State)
    .addNode("prepare_repair", () => ({}))
    .addNode("capture", async (state: { index: number; plan: { name: string }[] }) => ({ done: [state.plan[state.index]!.name] }))
    .addNode("repair", async (state: { clusterId: string }) => { await held; return { done: [state.clusterId] }; })
    .addEdge(START, "prepare_repair")
    .addConditionalEdges("prepare_repair", (state) => [new Send("capture", { ...state, index: 1 }), new Send("repair", { ...state, clusterId: "d-0000000000000100" })], ["capture", "repair"])
    .addEdge("capture", END)
    .addEdge("repair", END)
    .compile();
  const build = () => new StateGraph(State)
    .addNode("build", () => ({}))
    .addNode("repair", stage())
    .addEdge(START, "build")
    .addEdge("build", "repair")
    .addEdge("repair", END);
  return { build, release: () => release() };
}

test("running tasks and their subjects come from the checkpoint of a thread that runs", async () => {
  const root = scratch("dashboard-live-");
  const checkpoints = join(root, "checkpoints.sqlite");
  const graph = testGraph();
  const runner = graph.build().compile({ checkpointer: SqliteSaver.fromConnString(checkpoints) });
  const config = { configurable: { thread_id: "wf-live" } };
  const running = runner.invoke({ plan: [{ name: "case-a" }, { name: "case-b" }] }, config);
  const source: GraphSource = { kind: "workflow", checkpoints, compile: (checkpointer) => graph.build().compile(checkpointer === undefined ? {} : { checkpointer }) };
  // The capture finishes at once and the repair waits, so the stage's checkpoint in its namespace holds one finished and one open task.
  let tasks: Awaited<ReturnType<GraphReader["openTasks"]>> = [];
  for (let attempt = 0; attempt < 100; attempt++) {
    const reader = new GraphReader(source);
    tasks = await reader.openTasks("wf-live");
    const threads = reader.recentThreads(5);
    reader.close();
    if (tasks.length === 1) {
      deepStrictEqual(threads, ["wf-live"]);
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  deepStrictEqual(tasks.map(({ graph: kind, path, node, stage, subject, state }) => ({ kind, path, node, stage, subject, state })),
    [{ kind: "workflow", path: ["repair"], node: "repair", stage: "repair", subject: "d-0000000000000100", state: "running" }]);
  graph.release();
  await running;
  const reader = new GraphReader(source);
  deepStrictEqual(await reader.openTasks("wf-live"), [], "a finished thread has no open task");
  reader.close();
});

/** A thread `wf-1` of the fixture loop whose `repair` stage repairs the clusters `d-a` and `d-b` side by side, each as `repair` says. */
function repairThread(fixture: ReturnType<typeof fixtureRoot>, repair: (cluster: string) => Promise<void>) {
  const State = Annotation.Root({ done: Annotation<string[]>({ reducer: (left, right) => [...left, ...right], default: () => [] }) });
  const build = () => new StateGraph(State)
    .addNode("repair", new StateGraph(State)
      .addNode("prepare_repair", () => ({}))
      .addNode("repair", pausable(async (state: { clusterId: string }) => {
        await repair(state.clusterId);
        return { done: [state.clusterId] };
      }))
      .addEdge(START, "prepare_repair")
      .addConditionalEdges("prepare_repair", () => ["d-a", "d-b"].map((clusterId) => new Send("repair", { clusterId })), ["repair"])
      .addEdge("repair", END)
      .compile())
    .addEdge(START, "repair")
    .addEdge("repair", END);
  const checkpoints = join(fixture.root, "checkpoints.sqlite");
  const saver = SqliteSaver.fromConnString(checkpoints);
  const graph = build().compile({ checkpointer: saver });
  const reader = new GraphReader({ kind: "workflow", checkpoints, compile: (checkpointer) => build().compile(checkpointer === undefined ? {} : { checkpointer }) });
  const release = acquireExclusiveLock(fixture.sources.loops.lock(fixtureLoop), "test");
  return {
    run: (input: { done: string[] } | null) => invokePausable(graph, input, { configurable: { thread_id: "wf-1" } }, { folder: fixture.folder, log: () => {}, pollMilliseconds: 5 }, "wf-1", "workflow"),
    open: async () => {
      const snapshot = await takeSnapshot({ ...fixture.sources, graphs: [reader] }, null);
      deepStrictEqual(snapshot.problems, []);
      return snapshot.tasks.map((task) => `${task.path.join("/")}/${task.node} ${task.subject} ${task.state}`).sort();
    },
    close: () => {
      release();
      reader.close();
      saver.db.close();
    },
  };
}

/** A promise and what resolves it. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { opened, open: () => open() };
}

test("a task that stopped at a pause runs again once the loop is unpaused, and is gone when it finished", async () => {
  const fixture = fixtureRoot();
  const held = gate();
  const entered: string[] = [];
  const thread = repairThread(fixture, async (cluster) => {
    entered.push(cluster);
    if (cluster === "d-b") await held.opened;
  });
  setPaused(fixture.folder, null, true, new Date());
  const running = thread.run({ done: [] });
  try {
    await until(() => existsSync(join(fixture.root, "checkpoints.sqlite")));
    let open: string[] = [];
    for (let attempt = 0; attempt < 200 && open.length < 2; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      open = await thread.open();
    }
    writeLoopState(fixture.folder, loopState(true, false));
    deepStrictEqual(await thread.open(), ["repair/repair d-a paused", "repair/repair d-b paused"]);
    setPaused(fixture.folder, null, false, new Date());
    await until(() => entered.length === 2);
    for (let attempt = 0; attempt < 200 && open.length !== 1; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      open = await thread.open();
    }
    // LangGraph still keeps both tasks' interrupts here: the step has not ended.
    deepStrictEqual(open, ["repair/repair d-b running"]);
    // Paused again, the task a lane is busy with still runs.
    setPaused(fixture.folder, null, true, new Date());
    writeLoopState(fixture.folder, { ...loopState(false, true), lanes: { desktop: { paused: false, busy: { thread: "wf-1", node: "repair", subject: "d-b" } } } });
    deepStrictEqual(await thread.open(), ["repair/repair d-b running"]);
    setPaused(fixture.folder, null, false, new Date());
    held.open();
    await running;
    deepStrictEqual(await thread.open(), []);
  } finally {
    setPaused(fixture.folder, null, false, new Date());
    held.open();
    await running;
    thread.close();
  }
});

test("a task that failed is listed again while a resumed thread runs it, inside its stage", async () => {
  const fixture = fixtureRoot();
  const held = gate();
  let tries = 0;
  const thread = repairThread(fixture, async (cluster) => {
    if (cluster !== "d-a") return;
    // The first try fails after the other cluster's repair finished.
    if (++tries === 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      throw new Error("the repair failed");
    }
    await held.opened;
  });
  try {
    await rejects(thread.run({ done: [] }), /the repair failed/);
    const resumed = thread.run(null);
    await until(() => tries === 2);
    deepStrictEqual(await thread.open(), ["repair/repair d-a running"]);
    held.open();
    await resumed;
    deepStrictEqual(await thread.open(), []);
  } finally {
    held.open();
    thread.close();
  }
});

test("a checkpoint file that is no database is a problem that names it, and is not held open", async () => {
  const fixture = fixtureRoot();
  const checkpoints = join(fixture.root, "broken.sqlite");
  writeFileSync(checkpoints, "not a database ".repeat(100));
  const reader = new GraphReader({ ...graphSources(fixture.root).find((source) => source.kind === "workflow")!, checkpoints });
  const release = acquireExclusiveLock(fixture.sources.loops.lock(fixtureLoop), "test");
  try {
    const snapshot = await takeSnapshot({ ...fixture.sources, graphs: [reader], records: () => Promise.reject(new Error("the store is locked")) }, null);
    deepStrictEqual(snapshot.problems.map((problem) => problem.source), [`${checkpoints} thread wf-1`, "store.sqlite"]);
    match(snapshot.problems[0]!.message, /not a database/);
    ok(snapshot.stages.every((stage) => stage.running === 0));
    // Windows does not delete a file that is still open.
    rmSync(checkpoints);
  } finally {
    release();
    reader.close();
  }
});

test("p80 is the nearest-rank 80th percentile", () => {
  equal(p80([]), null);
  equal(p80([5]), 5);
  equal(p80([4, 6, 8, 8, 30]), 8);
  equal(p80([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 8);
});

function statsInput(overrides: Partial<StatsInput> = {}): StatsInput {
  return { threads: [], unreadable: { triage: 0, outcome: 0 }, records: [], activity: null, tunings: null, ...overrides };
}

function activity(node: string, minutes: number, pausedMinutes = 0, overrides: Partial<ActivityLine> = {}): ActivityLine {
  return {
    thread: "wf-1", graph: "workflow", stage: "repair", namespace: "repair:1", node, subject: null, lane: null, status: "succeeded",
    startedUtc: "2026-10-25T10:00:00.000Z", finishedUtc: new Date(Date.parse("2026-10-25T10:00:00.000Z") + minutes * minute).toISOString(), pausedMs: pausedMinutes * minute, ...overrides,
  };
}

function repairRecord(thread: string, cluster: string, attempt: string, repair: "passed" | "rejected", widening: "promoted" | "rejected" | null = null): EvalRecord {
  return record({
    recordId: `${thread}/${cluster}/repair/${attempt}`, jobKind: "repair", threadId: thread, subject: { kind: "discrepancy-cluster", id: cluster }, output: null,
    labels: {
      ...noLabels,
      repair: { outcome: repair, stage: repair === "rejected" ? "check" : null, reason: null, labelledUtc: "2026-10-25T10:00:00.000Z" },
      widening: widening === null ? null : { outcome: widening, stage: widening === "rejected" ? "character" : null, reason: null, commit: null, labelledUtc: "2026-10-25T10:00:00.000Z" },
    },
  });
}

test("p80 comes from the activity log less paused time, and routing nodes are left out", () => {
  const stats = stageStats(statsInput({
    activity: [activity("repair", 4), activity("repair", 6), activity("repair", 8), activity("repair", 10, 2), activity("repair", 30),
      activity("route_repair", 90), activity("wait_for_repair_quota", 300),
      // The stage's own task, which ran its subgraph, and a task that stopped at a pause.
      activity("repair", 200, 0, { namespace: "" }), activity("repair", 0, 0, { status: "interrupted" }),
    ],
  }));
  deepStrictEqual(stats.repair.duration, { p80Ms: 8 * minute, samples: 5, source: "activity" });
  deepStrictEqual(stats.capture.duration, { p80Ms: null, samples: 0, source: null });
});

test("a stage without logged tasks falls back to the workflow's eval records", () => {
  const stats = stageStats(statsInput({
    activity: [],
    records: [
      record({ durationMs: 2 * minute }), record({ recordId: "wf-1/d-0000000000000100/challenge/1", jobKind: "challenge", durationMs: 3 * minute }),
      record({ recordId: "run-1/x/hypothesis/1", origin: "eval-run", durationMs: 99 * minute }),
      record({ recordId: "wf-1/x/hypothesis/2", result: { status: "quota_exhausted", message: "limit" }, output: null, durationMs: 99 * minute }),
    ].map(statRecord),
  }));
  deepStrictEqual(stats.diagnose.duration, { p80Ms: 3 * minute, samples: 2, source: "records" });
});

test("a finished task counts for the stage of its namespace, and never twice", () => {
  const stage = (graph: ActivityLine["graph"], namespace: string, node: string, status = "succeeded") => timedStage({ graph, namespace, node, status });
  equal(stage("workflow", "capture:1", "compare"), "capture");
  equal(stage("workflow", "", "capture"), null, "the stage's own task runs its subgraph");
  equal(stage("workflow", "discovery:1", "discover"), null, "the discovery thread's own tasks are logged");
  equal(stage("discovery", "", "scenario"), "discovery");
  equal(stage("discovery", "", "conclude"), "discovery");
  equal(stage("tuning", "", "conclude"), "tune");
  equal(stage("loop", "", "tune"), null, "the tuning thread's own tasks are logged");
  equal(stage("loop", "", "run_thread"), null);
  equal(stage("workflow", "capture:1", "capture", "interrupted"), null);
  equal(stage("workflow", "capture:1", "capture", "failed"), "capture");
});

test("rejections per cluster and widenings before rejection count each repair try once", () => {
  const stats = stageStats(statsInput({
    records: [
      repairRecord("wf-1", "d-a", "1/try-1", "rejected"), repairRecord("wf-1", "d-a", "1/try-2", "passed", "rejected"),
      // A planned try: its plan and its two subtasks, of which only the plan's record has the widening's label.
      repairRecord("wf-1", "d-a", "2", "rejected"), repairRecord("wf-1", "d-a", "2/task-a", "rejected"), repairRecord("wf-1", "d-a", "2/task-b", "rejected"),
      repairRecord("wf-1", "d-b", "1", "passed", "promoted"), repairRecord("wf-1", "d-b", "1/task-a", "passed"),
      // A reviewed try: its first change, a review and the revision that answers it.
      repairRecord("wf-1", "d-e", "1/try-1", "rejected"), repairRecord("wf-1", "d-e", "1/try-1/revision-1", "rejected"),
      { ...repairRecord("wf-1", "d-e", "1/try-1/review-1", "rejected"), jobKind: "review" as const },
      // A cluster repair rejected before any widening, and a job that finished no try.
      repairRecord("wf-1", "d-c", "1", "rejected"), { ...repairRecord("wf-1", "d-d", "1", "rejected"), labels: noLabels },
    ].map(statRecord),
  }));
  deepStrictEqual(stats.repair.counts, [{ name: "rejections per cluster", value: 1, detail: "max 2 · 4 rejected of 6 tries" }]);
  deepStrictEqual(stats.widen.counts, [{ name: "widenings before rejection", value: 1, detail: "2 widenings · 1 promoted" }]);
});

test("the goal's steps count once whatever jobs they took, by what became of them", () => {
  const goal = (outcome: "promoted" | "rejected") => ({
    goal: "plain-model", outcome, stage: null, reason: null, leftBefore: 9, leftAfter: 4, rounds: 1, executionFailure: false, labelledUtc: "2026-10-25T10:00:00.000Z",
  });
  const job = (thread: string, step: string, kind: "goal-plan" | "goal-dev", outcome: "promoted" | "rejected") => record({
    recordId: `${thread}/${step}/${kind}`, jobKind: kind, threadId: thread, subject: { kind: "goal-step", id: step }, durationMs: 4 * minute,
    labels: { ...noLabels, goal: goal(outcome) },
  });
  const stats = stageStats(statsInput({
    records: [job("wf-1", "goal-1", "goal-plan", "promoted"), job("wf-1", "goal-1", "goal-dev", "promoted"), job("wf-2", "goal-1", "goal-dev", "rejected")].map(statRecord),
  }));
  deepStrictEqual(stats.goal, { duration: { p80Ms: 4 * minute, samples: 3, source: "records" }, counts: [{ name: "steps accepted", value: 1, detail: "of 2 steps" }] });
});

test("counts without data are missing, never zero", () => {
  const stats = stageStats(statsInput());
  for (const stage of Object.values(stats)) {
    for (const item of stage.counts) if (item.name !== "threads") equal(item.value, null, item.name);
  }
  const counted = stageStats(statsInput({
    threads: [
      { thread: "wf-1", triage: { discrepancies: 7, clusters: 3, newClusters: 1 }, dispositions: ["fixed", "merge_failed", "refuted"] },
      { thread: "wf-2", triage: null, dispositions: null },
    ],
    unreadable: { triage: 1, outcome: 2 }, tunings: 2,
    records: [
      record({ labels: { ...noLabels, check: "confirmed" } }), record({ recordId: "wf-1/d-2/hypothesis/1", labels: { ...noLabels, check: "refuted" } }),
      // A job that failed and one that abstained made no hypothesis.
      record({ recordId: "wf-1/d-3/hypothesis/1", result: { status: "quota_exhausted", message: "limit" }, output: null }),
      record({ recordId: "wf-1/d-4/hypothesis/1", output: { outcome: "abstain", reason: "no lead", explanation: null } }),
      record({ recordId: "disc-1/t-1/scenario/1", jobKind: "scenario", threadId: "disc-1", labels: { ...noLabels, discovery: { outcome: "proven", differing: 0, yield: null, provedBefore: null, measuredUnder: null, labelledUtc: "2026-10-25T10:00:00.000Z" } } }),
      record({ recordId: "disc-1/t-2/scenario/1", jobKind: "scenario", threadId: "disc-1", labels: { ...noLabels, discovery: { outcome: "not-proven", differing: 0, yield: null, provedBefore: null, measuredUnder: null, labelledUtc: "2026-10-25T10:00:00.000Z" } } }),
    ].map(statRecord),
  }));
  deepStrictEqual(counted.capture.counts, [
    { name: "discrepancies", value: 7, detail: "leaves out 1 unreadable thread" }, { name: "clusters", value: 3, detail: "1 new" },
  ]);
  deepStrictEqual(counted.diagnose.counts, [{ name: "hypotheses", value: 2, detail: "1 confirmed · 1 refuted" }]);
  deepStrictEqual(counted.discovery.counts, [{ name: "discoveries", value: 1, detail: "of 2 scenarios" }]);
  deepStrictEqual(counted.conclude.counts, [{ name: "fixes merged", value: 1, detail: "1 merges failed · 1 threads concluded · leaves out 2 unreadable threads" }]);
  deepStrictEqual(counted.tune.counts, [{ name: "tunings run", value: 2, detail: null }]);
});

const fixtureLoop = "loop-20261025T100000Z-0001";
const loopDocument = (status: LoopDocument["status"] = "running"): LoopDocument => ({
  schemaVersion: 1, loopId: fixtureLoop, startedUtc: "2026-10-25T10:00:00.000Z", options: { arguments: [], maxRuns: null }, status,
  iterations: [{
    thread: "wf-1", startedUtc: "2026-10-25T10:00:00.000Z", endedUtc: null, exitStatus: null, summary: null, tuning: null,
    decision: status === "running" ? null : { next: "converged", reasons: ["nothing changed"] },
  }],
  threads: [{ thread: "wf-1", graph: "workflow", startedUtc: "2026-10-25T10:00:00.000Z", endedUtc: null, reason: "the loop started" }],
});
const loopState = (paused: boolean, pausing: boolean): LoopState => ({
  paused, pausing, updatedUtc: "2026-10-25T10:05:00.000Z",
  lanes: { desktop: { paused: false, busy: { thread: "wf-1", node: "capture", subject: "case-a" } }, vm: { paused: true, busy: null } },
});

test("the loop status follows its document, its lock, its flag and its state", () => {
  const running = loopDocument();
  equal(loopStatus(loopDocument("converged"), loopState(false, false), null, false), "ended");
  equal(loopStatus(running, loopState(false, false), { paused: true }, false), "interrupted");
  equal(loopStatus(running, null, null, true), "running");
  equal(loopStatus(running, loopState(false, false), { paused: false }, true), "running");
  equal(loopStatus(running, loopState(false, false), { paused: true }, true), "pausing");
  equal(loopStatus(running, loopState(false, true), { paused: true }, true), "pausing");
  equal(loopStatus(running, loopState(true, false), { paused: true }, true), "paused");
  equal(loopStatus(running, loopState(true, false), { paused: false }, true), "running", "the unpause is seen before the loop writes its state");
});

test("a look at a lock says whether another process holds it, and does not keep a waiting process from taking it", async () => {
  const lock = join(scratch("dashboard-lock-"), "run.lock");
  equal(exclusivelyLocked(lock), false);
  equal(existsSync(lock), false, "a look creates no lock file");
  const holder = await holdLocks(lock);
  equal(exclusivelyLocked(lock), true);
  await holder.kill();
  equal(exclusivelyLocked(lock), false);
  acquireExclusiveLock(lock, "test", 500)();
});

/** A repository's `out/` with one loop, written by the loop driver's own writers, and a workflow thread's documents. */
function fixtureRoot(status: LoopDocument["status"] = "running") {
  const root = scratch("dashboard-loop-");
  const loops = loopPaths(root);
  const folder = loops.folder(fixtureLoop);
  writeLoopDocument(loops.document(fixtureLoop), loopDocument(status));
  writeLoopState(folder, loopState(false, false));
  // The loop driver also keeps the graphs' drawings in `out/loop/graphs/`, which is not a loop.
  mkdirSync(loops.graphs, { recursive: true });
  writeFileSync(join(loops.graphs, "loop.json"), "{}");
  for (const minutes of [3, 5]) appendActivity(folder, activity("capture", minutes, 0, { stage: "capture", namespace: "capture:1" }));
  const threadFolder = (thread: string) => join(root, "out", "workflow", "threads", thread);
  mkdirSync(threadFolder("wf-1"), { recursive: true });
  writeFileSync(join(threadFolder("wf-1"), "triage.json"), JSON.stringify({ totals: { discrepancies: 4, clusters: 2, newClusters: 2 } }));
  const store = new SqliteStore(":memory:");
  const agentFolder = join(root, "lane-vm");
  const sources: DashboardSources = {
    loops, lanes: () => [{ name: "desktop", kind: "local" }, { name: "vm", kind: "agent", folder: agentFolder, rider: null }, { name: "spare", kind: "local" }],
    threadFolder, threadsRoot: join(root, "out", "workflow", "threads"), tuningCycles: join(root, "out", "evals", "tuning", "cycles"),
    records: recordReader(store), store: "store.sqlite", files: new FileCache(), graphs: [], now: () => new Date("2026-10-25T10:06:00.000Z"),
  };
  const learning: LearningSources = {
    paths: workflowPaths(root), records: answerlessReader(store), now: sources.now,
    settings: () => ({ retro: { default: { after: [1, 5], thenEvery: 5 }, jobs: {}, tasks: {} } }),
  };
  return { root, folder, agentFolder, sources, store, learning };
}

test("the snapshot shows the newest loop, its lanes, its stats and an unreadable document as a problem", async () => {
  const fixture = fixtureRoot();
  await putRecord(fixture.store, record());
  setPaused(fixture.folder, "vm", true, new Date());
  writeFileSync(join(fixture.sources.threadFolder("wf-1"), "outcome.json"), "{ not json");
  const release = acquireExclusiveLock(fixture.sources.loops.lock(fixtureLoop), "test");
  try {
    const snapshot = await takeSnapshot(fixture.sources, null);
    deepStrictEqual(snapshot.loops, [fixtureLoop]);
    deepStrictEqual([snapshot.loop?.id, snapshot.loop?.status, snapshot.loop?.ended, snapshot.live], [fixtureLoop, "running", null, true]);
    deepStrictEqual(snapshot.loop?.lanes, [
      { name: "desktop", paused: false, busy: { thread: "wf-1", node: "capture", subject: "case-a" } }, { name: "vm", paused: true, busy: null },
    ]);
    const capture = snapshot.stages.find((stage) => stage.id === "capture")!;
    deepStrictEqual(capture.stats.duration, { p80Ms: 5 * minute, samples: 2, source: "activity" });
    equal(capture.stats.counts[0]!.value, 4);
    equal(snapshot.stages.find((stage) => stage.id === "diagnose")!.stats.counts[0]!.value, 1);
    equal(snapshot.problems.length, 1);
    match(snapshot.problems[0]!.source, /outcome\.json$/);
    // A document that changed is read again.
    writeFileSync(join(fixture.sources.threadFolder("wf-1"), "outcome.json"), JSON.stringify({ clusters: [{ disposition: "fixed" }] }));
    const again = await takeSnapshot(fixture.sources, null);
    deepStrictEqual([again.problems, again.stages.find((stage) => stage.id === "conclude")!.stats.counts[0]!.value], [[], 1]);
  } finally {
    release();
  }
  // Without a process that runs it, the loop is interrupted and its last state's capture runs no longer.
  const interrupted = await takeSnapshot(fixture.sources, null);
  deepStrictEqual([interrupted.loop?.status, interrupted.live, interrupted.loop?.lanes[0]?.busy], ["interrupted", false, null]);
  const ended = await takeSnapshot(fixtureRoot("converged").sources, null);
  deepStrictEqual([ended.loop?.status, ended.loop?.ended, ended.live], ["ended", { outcome: "converged", reasons: ["nothing changed"] }, false]);
  const missing = await takeSnapshot(fixture.sources, "loop-unknown");
  equal(missing.loop, null);
  match(missing.problems.map((problem) => problem.message).join("\n"), /There is no loop loop-unknown/);
  equal(missing.stages.find((stage) => stage.id === "start")!.stats.counts[0]!.value, 0, "a loop that is not there does not show every thread's stats");
  match((await takeSnapshot(fixture.sources, "loop-../../x")).problems[0]!.message, /is not a loop ID/);
});

test("the eval records are read again only when another process changed the store", async () => {
  const path = join(scratch("dashboard-records-"), "store.sqlite");
  const writer = new SqliteStore(path);
  const reader = new SqliteStore(path);
  try {
    const records = recordReader(reader);
    deepStrictEqual(await records(), []);
    await putRecord(writer, record());
    const first = await records();
    deepStrictEqual(first, [statRecord(record())]);
    equal(await records(), first);
  } finally {
    reader.close();
    writer.close();
  }
});

test("the dashboard follows a loop the loop driver runs: its captures, its pause and its end", async () => {
  const root = scratch("dashboard-driver-");
  const checkpoints = join(root, "workflow.sqlite");
  const loops = loopPaths(root);
  const readers = graphSources(root).map((source) => new GraphReader(source.kind === "workflow" ? { ...source, checkpoints } : source));
  const sources: DashboardSources = {
    ...fixtureRoot().sources, loops, lanes: () => [{ name: "desktop", kind: "local" }], graphs: readers, threadFolder: (thread) => join(root, "threads", thread),
  };
  // The dashboard starts before the first loop: there are no checkpoint files yet.
  deepStrictEqual((await takeSnapshot(sources, null)).loops, []);
  const run = workflowOn(root, ["desktop"], ["a", "b"], checkpoints);
  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  let holding = false;
  run.steps.during = async (name) => {
    if (name !== "a") return;
    holding = true;
    await released;
  };
  const loop = loopOn(run, startOf([]), quietSteps(run.paths, run.workflow, run.log), { statePollMilliseconds: 1 });
  const brief = (task: { graph: string; node: string; subject: string | null; lane: string | null; state: string }) => `${task.graph} ${task.node} ${task.subject ?? "-"} ${task.lane ?? "-"} ${task.state}`;
  try {
    await until(() => holding);
    const capturing = await takeSnapshot(sources, null);
    deepStrictEqual(capturing.problems, []);
    deepStrictEqual([capturing.loop?.id, capturing.loop?.status, capturing.live], [loopId, "running", true]);
    // The loop's run_thread runs the thread, whose own task counts; run_thread is only marked in the loop graph's drawing.
    deepStrictEqual(capturing.tasks.map((task) => `${brief(task)}${task.hosting ? " (hosting)" : ""}`), ["loop run_thread - - running (hosting)", "workflow capture a desktop running"]);
    equal(capturing.stages.find((stage) => stage.id === "capture")!.running, 1);
    applyControl(sources, { loop: loopId, lane: null, paused: true });
    equal((await takeSnapshot(sources, null)).loop?.status, "pausing");
    release();
    await until(() => readLoopState(loops.folder(loopId))!.paused);
    const paused = await takeSnapshot(sources, null);
    deepStrictEqual([paused.loop?.status, paused.tasks.filter((task) => !task.hosting).map(brief)], ["paused", ["workflow route_cases - - paused"]]);
    applyControl(sources, { loop: loopId, lane: null, paused: false });
    equal(await loop, 0, run.lines.join("\n"));
    const ended = await takeSnapshot(sources, null);
    deepStrictEqual([ended.problems, ended.loop?.status, ended.loop?.ended?.outcome, ended.tasks], [[], "ended", "converged", []]);
    deepStrictEqual(ended.stages.find((stage) => stage.id === "capture")!.stats.duration.samples, 6, "two captures, two compares, triage and inventory");
    throws(() => applyControl(sources, { loop: loopId, lane: null, paused: true }), /has ended converged/);
  } finally {
    release();
    applyControlQuietly(sources);
    await loop;
    run.workflow.close();
    for (const reader of readers) reader.close();
  }
});

/** Unpauses the loop if it still runs, so a failed test does not wait for it. */
function applyControlQuietly(sources: DashboardSources): void {
  if (listLoops(sources.loops).length > 0 && readLoopDocument(sources.loops.document(loopId)).status === "running") applyControl(sources, { loop: loopId, lane: null, paused: false });
}

test("the snapshot has a stage box for every stage subgraph of the workflow, listing that subgraph's nodes", async () => {
  const fixture = fixtureRoot();
  const readers = graphSources(fixture.root).map((source) => new GraphReader(source));
  try {
    const snapshot = await takeSnapshot({ ...fixture.sources, graphs: readers }, null);
    for (const id of workflowStageIds) ok(snapshot.stages.some((stage) => stage.id === id), `no box for stage ${id}`);
    deepStrictEqual(snapshot.stages.find((stage) => stage.id === "start")!.nodes, ["workflow:build"]);
    ok(snapshot.stages.find((stage) => stage.id === "capture")!.nodes.includes("workflow:route_cases"));
    // The workflow's discovery stage runs a discovery thread, whose own graph's nodes are that stage too.
    deepStrictEqual(snapshot.stages.find((stage) => stage.id === "discovery")!.nodes.slice(0, 2), ["workflow:discover", "discovery:prepare"]);
    deepStrictEqual(snapshot.stages.find((stage) => stage.id === "conclude")!.nodes, ["workflow:conclude"]);
  } finally {
    for (const reader of readers) reader.close();
  }
});

test("a control pauses as the loop command does and keeps the other flags; an ended loop and an unknown lane are refused", () => {
  const fixture = fixtureRoot();
  const control = (request: { lane: string | null; paused: boolean }) => applyControl(fixture.sources, { loop: fixtureLoop, ...request });
  throws(() => control({ lane: "nowhere", paused: true }), /has no lane nowhere; its lanes are desktop, vm/);
  throws(() => control({ lane: "spare", paused: true }), /has no lane spare/, "a lane of the profile the loop does not run on");
  equal(existsSync(controlPath(fixture.folder)), false);
  control({ lane: "vm", paused: false });
  // An agent lane's flag is also in its folder, where its agent's readers find it.
  equal(LanePausedSchema.parse(JSON.parse(readFileSync(lanePausedPath(fixture.agentFolder), "utf8"))).paused, false);
  control({ lane: null, paused: true });
  deepStrictEqual(readControl(fixture.folder), { paused: true, lanes: { vm: { paused: false } }, updatedUtc: "2026-10-25T10:06:00.000Z" });
  const ended = fixtureRoot("converged");
  throws(() => applyControl(ended.sources, { loop: fixtureLoop, lane: null, paused: true }), /has ended converged/);
  equal(existsSync(controlPath(ended.folder)), false);
});

test("the server serves the page, the snapshot and the controls only to its own page with its token", async () => {
  const fixture = fixtureRoot();
  const lines: string[] = [];
  const server = createDashboardServer({ ...fixture.sources, learning: fixture.learning, bundle: "console.log('bundle')", log: (line) => lines.push(line) });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const shell = await fetch(`${base}/`);
    deepStrictEqual([shell.headers.get("x-frame-options"), shell.headers.get("content-security-policy")], ["DENY", "frame-ancestors 'none'"]);
    const page = await shell.text();
    const token = /name="dashboard-token" content="([0-9a-f]+)"/.exec(page)![1]!;
    equal(await (await fetch(`${base}/app.js`)).text(), "console.log('bundle')");
    equal(((await (await fetch(`${base}/api/snapshot`)).json()) as { loop: { id: string } }).loop.id, fixtureLoop);
    const control = (body: unknown, headers: Record<string, string>) => fetch(`${base}/api/control`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
    const body = { loop: fixtureLoop, lane: "desktop", paused: true };
    equal((await control(body, {})).status, 403);
    equal((await control(body, { "x-dashboard-token": token, origin: "http://evil.example" })).status, 403);
    equal((await control({ ...body, lane: "nowhere" }, { "x-dashboard-token": token })).status, 404);
    equal((await control({ loop: "../escape", lane: null, paused: true }, { "x-dashboard-token": token })).status, 400);
    equal((await control(body, { "x-dashboard-token": token, origin: base })).status, 200);
    deepStrictEqual(readControl(fixture.folder).lanes, { desktop: { paused: true } });
    deepStrictEqual(lines, ["Dashboard: paused lane desktop of loop loop-20261025T100000Z-0001."]);
    equal((await fetch(`${base}/nothing`)).status, 404);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("the server gives the costs, the counts and the retros without the agents' answers", async () => {
  const { sources, learning, store } = fixtureRoot();
  const cost = (costUsd: number) => ({ inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, costUsd });
  const old = record({ recordId: "wf-1/a/hypothesis/1", usage: cost(2), finishedUtc: "2026-10-01T10:01:00.000Z" });
  const recent = record({ recordId: "wf-1/b/hypothesis/1", usage: cost(3), finishedUtc: "2026-10-25T10:01:00.000Z" });
  await putRecord(store, old);
  await putRecord(store, recent);
  ok((await learning.records()).every((item) => item.output === null));
  const finding = {
    title: "It guesses", problem: "p", extent: "1 of 1", exit: "tuning" as const, proposal: "Read first.", runs: [{ run: "r1", why: "w" }],
    success: { number: "share" as const, field: "wentWrong", test: "is" as const, value: "true", better: "lower" as const, target: 10, why: "w", today: 40, over: 5, guard: null },
  };
  writeRetro(learning.paths, {
    schemaVersion: 4, retroId: "retro-1", topic: "hypothesis", trial: false, endedUtc: "2026-10-20T00:00:00.000Z", record: "retro-1/retro/1",
    lastUtc: old.finishedUtc, open: [], runs: { r1: old.recordId }, read: ["r1"], answer: { outcome: "findings", reason: "why", findings: [finding] },
  });
  const server = createDashboardServer({ ...sources, learning, bundle: "", log: () => {} });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/learning`;
  try {
    const view = (await (await fetch(address)).json()) as LearningView;
    deepStrictEqual([view.costs.total.usd, view.costs.byJob.map((group) => group.name)], [5, ["hypothesis"]]);
    // The recent run belongs to a thread without an end, so only the old one counts, and the retro looked at that one.
    deepStrictEqual(view.jobs, [{ topic: "hypothesis", all: 2, counted: 1, nextAt: 5 }]);
    // Both runs are about one difference in one thread.
    deepStrictEqual(view.tasks, [{ topic: "fix", all: 1, counted: 0, nextAt: 1 }]);
    deepStrictEqual(view.retros.map(({ retroId, runs, findings }) => [retroId, runs, findings]), [
      ["retro-1", 1, [{ ...finding, success: 'share where wentWrong is "true": 40% when found, target at most 10%', tools: [], runs: [{ record: old.recordId, why: "w" }] }]],
    ]);
    equal(((await (await fetch(`${address}?days=7`)).json()) as LearningView).costs.total.usd, 3);
    for (const days of ["0", "-1", "x", ""]) equal((await fetch(`${address}?days=${days}`)).status, 400);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("pages that ask at once share a snapshot, but one begun before a control is not given to a page that asks after it", async () => {
  const fixture = fixtureRoot();
  const held = gate();
  let taken = 0;
  const records = async () => {
    if (++taken === 1) await held.opened;
    return [];
  };
  const server = createDashboardServer({ ...fixture.sources, learning: fixture.learning, records, bundle: "", log: () => {} });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const paused = async () => ((await (await fetch(`${base}/api/snapshot`)).json()) as { loop: { paused: boolean } }).loop.paused;
  try {
    const token = /content="([0-9a-f]+)"/.exec(await (await fetch(`${base}/`)).text())![1]!;
    const before = [paused(), paused()];
    await until(() => taken === 1);
    const body = JSON.stringify({ loop: fixtureLoop, lane: null, paused: true });
    equal((await fetch(`${base}/api/control`, { method: "POST", body, headers: { "x-dashboard-token": token } })).status, 200);
    equal(await paused(), true);
    held.open();
    await Promise.all(before);
    equal(taken, 2);
  } finally {
    held.open();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("running nodes are marked in LangGraph's drawing without changing it", () => {
  const drawing = "graph TD;\n\tstart(start)\n\tcapture_capture(capture)\n\trepair_repair(repair)\n";
  equal(markRunning(drawing, []), drawing);
  equal(markRunning(drawing, [["missing"]]), drawing);
  deepStrictEqual(drawnIds(["capture"], "capture"), ["capture_capture", "capture"]);
  deepStrictEqual(drawnIds([], "rank"), ["rank"]);
  // A stage of one node is drawn as the stage itself, so its node is marked by the stage's ID.
  match(markRunning(drawing, [drawnIds(["capture"], "capture"), drawnIds(["capture"], "capture"), drawnIds(["repair"], "repair"), drawnIds(["start"], "build")]),
    /^graph TD;\n(\t.*\n){3}\tclassDef running .*\n\tclass capture_capture,repair_repair,start running;\n$/);
});

test("the React client bundles", async () => {
  const bundle = await bundleClient();
  ok(bundle.length > 1000);
  match(bundle, /api\/snapshot/);
});

test("LangGraph draws each stage subgraph of the workflow inside its drawing", async () => {
  const reader = new GraphReader(graphSources(scratch("dashboard-drawing-")).find((source) => source.kind === "workflow")!);
  const drawing = await reader.drawing();
  reader.close();
  for (const stage of ["capture", "diagnose", "repair", "widen"]) match(drawing, new RegExp(`\\tsubgraph ${stage}\\n`));
  match(drawing, new RegExp(`\\t${drawnIds(["diagnose"], "hypothesize")[0]}\\(hypothesize\\)`));
  // LangGraph draws a stage of a single node as that node.
  match(drawing, /\t__start__ --> start;/);
});

test("the real dashboard serves its page beside a loop and ends when the loop's channel closes", async () => {
  const child = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("../src/dashboard/dashboard-main.ts", import.meta.url)), "--port", "0"], { stdio: ["ignore", "pipe", "inherit", "ipc"] });
  const exit = once(child, "exit");
  const [line] = await once(createInterface(child.stdout!), "line") as [string];
  const address = /^Loop dashboard: http:\/\/127\.0\.0\.1:(\d+)\/ \(ends with the loop\)$/.exec(line);
  ok(address !== null, line);
  equal(await servesDashboard(Number(address[1])), true);
  child.disconnect();
  deepStrictEqual(await exit, [0, null]);
});

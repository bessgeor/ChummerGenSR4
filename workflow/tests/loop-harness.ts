// A loop over the real workflow graph for tests: its captures hold desktop lanes, and nothing is diagnosed, discovered or tuned.
import { noGoal } from "./goal-fixtures.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { InMemoryStore, MemorySaver } from "@langchain/langgraph";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import type { PlannedCase } from "../src/cases/case-plan.js";
import type { ComposedWorkflow } from "../src/compose-workflow.js";
import { buildWorkflowGraph, type DiagnosisSteps, type InventoryInput, type LoopSteps as ConcludeSteps, type RepairSteps, type WideningSteps, type WorkflowSteps } from "../src/graph/workflow-graph.js";
import { runWorkflow, threadProgress, type RunDependencies } from "../src/graph/run-workflow.js";
import { DesktopLane } from "../src/host/desktop-lane.js";
import { SetupError } from "../src/host/setup-error.js";
import { controlFilePauses } from "../src/lanes/host-lanes.js";
import { LanePool } from "../src/lanes/lane-pool.js";
import type { LaneDefinition } from "../src/lanes/lane-settings.js";
import { type PauseGate } from "../src/loop/loop-control.js";
import type { Conclusion, ConcludeInput } from "../src/loop/loop-service.js";
import type { OutcomeDocument } from "../src/loop/outcome.js";
import type { Arguments } from "../src/options/arguments.js";
import type { RunOptions } from "../src/options/run-options.js";
import { loopPaths, readLoopDocument, stopRequested, writeLoopDocument } from "../src/loop-driver/loop-document.js";
import type { LoopSteps } from "../src/loop-driver/loop-graph.js";
import { openLoopCheckpointer, runLoop, type LoopDependencies } from "../src/loop-driver/run-loop.js";
import { parseLoopArguments } from "../src/loop-driver/loop-arguments.js";
import type { InputFingerprints } from "../src/steps/input-fingerprints.js";
import type { StepContext, StepOutcome } from "../src/steps/step-outcome.js";
import { noDiscovery } from "./thread-discovery-fixtures.js";
import { fixtureAgents } from "./agent-fixtures.js";
import { agents } from "./tuning-auto-fixtures.js";
import { openCheckpointSaver } from "../src/graph/checkpoint-database.js";
import { sqliteCheckpointedThread } from "../src/graph/checkpointed-thread.js";

export const loopId = "loop-20261101T100000Z-0000abcd";
export const now = () => new Date("2026-11-01T10:00:00Z");
export const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Waits until what a test expects to happen has happened; how long it takes depends on the machine's load. */
export async function until(happened: () => boolean): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!happened()) {
    if (Date.now() >= deadline) throw new Error(`Nothing happened within 10 s: ${happened.toString()}`);
    await tick();
  }
}

export const fingerprints: InputFingerprints = {
  canonicalExecutable: "e", canonicalSupport: "s", canonicalSupportStat: "ss", tessdata: "default", candidate: "c", overlay: "none", captureTools: "ct", compareTools: "mt", candidateSource: "src", environment: "env",
};

export function plannedCase(name: string): PlannedCase {
  return { name, characterFile: `${name}.chum`, fixturePath: `${name}.chum`, mode: "build", actions: [], startupDelaySeconds: 0, settleMilliseconds: 0, captureFilter: null };
}

export const off = (stage: string) => () => {
  throw new Error(`${stage} is off`);
};
export const noDiagnosis: DiagnosisSteps = { prepare: off("diagnosis"), hypothesize: off("diagnosis"), challenge: off("diagnosis"), waitForQuota: off("diagnosis"), check: off("diagnosis"), finish: off("diagnosis") };
export const noRepair: RepairSteps = { prepare: off("repair"), repair: off("repair"), waitForQuota: off("repair"), finish: off("repair") };
export const noWidening: WideningSteps = { prepare: off("widening"), widen: off("widening"), promote: off("widening"), rollBack: off("widening"), finish: off("widening") };

/** A capture holds a desktop lane of the pool while `during` runs; its case `fail` fails with a setup error. */
export class LaneSteps implements WorkflowSteps {
  readonly captureLanes: number;
  during: (name: string) => Promise<void> = async () => {};
  fail: string | null = null;

  constructor(private readonly pool: LanePool) {
    this.captureLanes = pool.lanes.length;
  }

  async build(): Promise<InputFingerprints> {
    return fingerprints;
  }

  async capture(_context: StepContext, item: PlannedCase): Promise<StepOutcome> {
    const held = await this.pool.acquire();
    try {
      await this.during(item.name);
      if (this.fail === item.name) throw new SetupError(`capture ${item.name} exited with 3`);
    } finally {
      await held.release();
    }
    return { case: item.name, status: 0, runFolder: `runs/${item.name}`, key: `k-${item.name}`, reusedFrom: null };
  }

  async compare(_context: StepContext, capture: StepOutcome): Promise<StepOutcome> {
    return capture;
  }

  async triage(input: { plan: readonly PlannedCase[] }) {
    return { path: "triage.json", discrepancies: 0, clusters: 0, newClusters: 0, otherFindings: 0, cases: input.plan.length };
  }

  async retake(): Promise<never> {
    throw new Error("No cluster is retaken here.");
  }

  async inventory(input: InventoryInput) {
    return {
      folder: "inventory", classes: 1, activeClasses: 1, controls: { active: 1, observed: 1 }, interactions: { active: 1, exercised: 1 },
      tuples: { planned: input.plan.length, observed: input.plan.length }, unresolved: 0,
    };
  }
}

/** Concludes a thread with nothing changed and writes its `outcome.json` where the loop reads it. */
export class Conclude implements ConcludeSteps {
  constructor(private readonly threadFolder: (threadId: string) => string) {}

  conclude(input: ConcludeInput): Conclusion {
    const document: OutcomeDocument = {
      threadId: input.threadId, outcome: "verified_for_scope", scope: { cases: input.plan.map((item) => item.name), captures: null },
      problems: { cases: [], otherFindings: 0 }, clusters: [], accepted: null, merge: null,
      measures: { clusters: 0, fixed: 0, fixRate: null, attempts: 0, modelMilliseconds: 0, elapsedMilliseconds: null, pausedMilliseconds: 0 }, discovery: null, coverage: null, goal: null,
      concludedUtc: now().toISOString(),
    };
    const path = join(this.threadFolder(input.threadId), "outcome.json");
    mkdirSync(this.threadFolder(input.threadId), { recursive: true });
    writeFileSync(path, JSON.stringify(document));
    return { document, path };
  }
}

export function lock(name: string, path: string): DesktopLane {
  return new DesktopLane({
    name, lockPath: path, pollMilliseconds: 10, unreadableTimeoutMilliseconds: 100, heartbeatMilliseconds: 20, staleAfterMilliseconds: 60_000,
    host: "this-host", processId: 1000, isRunning: () => true, log: () => {},
  });
}

/**
 * The workflow of a loop in `root`: threads of the real workflow graph over cases on the local desktop lanes `lanes`,
 * whose flags the loop's control file sets, without diagnosis or discovery. Its threads are checkpointed in the file
 * `checkpoints`, or in memory.
 */
export function workflowOn(root: string, lanes: readonly string[], cases: readonly string[], checkpoints: string | null = null) {
  const paths = loopPaths(root);
  const threadFolder = (threadId: string) => join(root, "threads", threadId);
  const definitions: LaneDefinition[] = lanes.map((name) => ({ name, kind: "local" as const }));
  const lines: string[] = [];
  const log = (line: string) => lines.push(line);
  const pool = new LanePool(lanes.map((name) => ({ name, lock: lock(name, join(root, `${name}.lock`)), remote: null })), 10, { host: "this-host", user: "me" },
    controlFilePauses(paths.folder(loopId), definitions, log, now));
  const steps = new LaneSteps(pool);
  const memory = new MemorySaver();
  const file = checkpoints === null ? null : openCheckpointSaver(checkpoints);
  const checkpointer = file ?? memory;
  const graph = buildWorkflowGraph(steps, noDiagnosis, noRepair, noWidening, new Conclude(threadFolder), noDiscovery, noGoal).compile({ checkpointer, store: new InMemoryStore() });
  const options: RunOptions = {
    caseFile: "cases.json", cases: [], captures: [], settingsOverlay: null, threshold: null, canonicalCache: "cache", canonicalCacheSource: "default", noOcr: false, tessdata: null,
    only: null, recapture: false, diagnosis: false, agents: resolveAgentSettings(fixtureAgents), unattended: false, certificates: "certificates", repair: null, widening: false,
  };
  const dependencies: RunDependencies = {
    graph, resolveOptions: () => options, prepareThread: (_command, resolved) => resolved, planCases: () => ({ cases: cases.map(plannedCase), excluded: [] }),
    certificateProblems: () => [], head: () => ({ branch: "main", commit: "c0ffee" }), threadTraces: () => [],
    checkpointedThread: (threadId) => (file !== null ? sqliteCheckpointedThread(file, threadId) : Object.keys(memory.storage).includes(threadId) ? threadId : null), recordPause: () => {},
    readCase: () => ({
      execution: { coverageValid: true, invalidReasons: [], contiguous: true, failures: 0, optionalAbsent: 0, canonicalSource: "live" },
      visual: { passed: 1, failed: 0, report: null },
    }),
    log, now,
  };
  const workflow: ComposedWorkflow = {
    run: (command, request) => runWorkflow(command, dependencies, request), progress: (threadId) => threadProgress(graph, threadId, dependencies.threadTraces), close: () => file?.db.close(),
  };
  return { paths, threadFolder, steps, workflow, lines, log };
}

export function startOf(args: string[]) {
  const command = parseLoopArguments(args);
  if (command.kind !== "start") throw new Error(`expected start, got ${command.kind}`);
  return command;
}

/** Loop steps whose threads run on `workflow` and change nothing, and whose tuning is never due. */
export function quietSteps(paths: ReturnType<typeof loopPaths>, workflow: ComposedWorkflow, log: (line: string) => void, pause?: (threadId: string) => Partial<PauseGate>) {
  let threads = 0;
  return (id: string): LoopSteps => ({
    newThreadId: () => `wf-${++threads}`,
    threadProgress: (threadId) => workflow.progress(threadId),
    runThread: (threadId, args: Arguments, reason) => workflow.run({ kind: "start", arguments: args }, {
      threadId, loopControl: { folder: paths.folder(id), log, reason, pollMilliseconds: 1, ...pause?.(threadId) },
    }),
    resumeThread: (threadId, reason) => workflow.run({ kind: "resume", threadId }, { loopControl: { folder: paths.folder(id), log, reason, pollMilliseconds: 1 } }),
    readyGoals: () => [],
    blockGoal: () => {},
    publish: async () => ({ failure: null, fixes: [] }),
    threadSummary: () => ({ outcome: "verified_for_scope", fixed: [], merged: [], sourceChanged: false, admitted: [] }),
    tuningStarted: () => false,
    tune: async () => ({ kind: "not_due", count: 0, every: 12 }),
    writeLoop: (document) => writeLoopDocument(paths.document(id), document),
    readLoop: () => readLoopDocument(paths.document(id)),
    stopRequested: () => stopRequested(paths, id),
    now,
    log,
  });
}

export type Run = ReturnType<typeof workflowOn>;

/** Runs `npm run loop` as `command` names it on the loop in `run`, whose graph is checkpointed in its `out/loop/`. */
export function loopOn(run: Run, command: ReturnType<typeof startOf> | { readonly kind: "resume"; readonly loopId: string }, steps: (id: string) => LoopSteps,
  dependencies: Partial<Pick<LoopDependencies, "newLoopId" | "now" | "lanes" | "statePollMilliseconds">> = {}): Promise<number> {
  return runLoop(command, {
    paths: run.paths, newLoopId: () => loopId, now, log: run.log, lanes: ["desktop"], ...dependencies,
    compose: (id) => {
      const checkpointer = openLoopCheckpointer(run.paths);
      return { checkpointer, steps: steps(id), close: () => checkpointer.db.close() };
    },
  });
}

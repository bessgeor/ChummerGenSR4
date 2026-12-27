import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { exclusivelyLocked } from "../host/exclusive-lock.js";
import type { LaneDefinition } from "../lanes/lane-settings.js";
import { activityPath, controlPath, readActivity, readControl, readLoopState, statePath, type ActivityLine, type ControlState, type LoopState } from "../loop/loop-control.js";
import { checkLoopId, readLoopDocument, type LoopDocument, type LoopPaths } from "../loop-driver/loop-document.js";
import { readDocument } from "../steps/read-document.js";
import type { FileCache } from "./file-cache.js";
import type { GraphReader } from "./graphs.js";
import { stageStats, type StatRecord, type StatsInput, type ThreadFacts } from "./stage-stats.js";
import { hostedGraph, stageTitles } from "./stages.js";
import { stageIds, type LaneView, type StageId, type LoopStatus, type LoopView, type Problem, type Snapshot, type TaskView } from "./snapshot.js";

/** Where the dashboard reads from. */
export type DashboardSources = {
  readonly loops: LoopPaths;
  /** The desktop lanes the profile declares, read when a control needs them. */
  readonly lanes: () => readonly LaneDefinition[];
  /** A workflow thread's folder. */
  readonly threadFolder: (threadId: string) => string;
  /** `out/workflow/threads/`: every workflow thread, for the stats without a loop. */
  readonly threadsRoot: string;
  /** `out/evals/tuning/cycles/`: every tuning cycle, for the stats without a loop. */
  readonly tuningCycles: string;
  readonly records: () => Promise<readonly StatRecord[]>;
  /** The file `records` reads, named when it cannot be read. */
  readonly store: string;
  readonly files: FileCache;
  readonly graphs: readonly GraphReader[];
  readonly now: () => Date;
};

/** Threads read per graph without a loop: the most recent ones are the only ones that may still run. */
const recentThreads = 5;

/** The parts of a thread's `triage.json` and `outcome.json` the stats use. */
const TriageTotalsSchema = z.object({ totals: z.object({ discrepancies: z.number().int(), clusters: z.number().int(), newClusters: z.number().int() }) });
const OutcomeClustersSchema = z.object({ clusters: z.array(z.object({ disposition: z.string(), coveredBy: z.string().optional() })) });

function folders(root: string): string[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

/** The loops with a `loop.json`, newest first: loop IDs are `loop-` and their start time; other folders, such as `graphs/`, are not loops. */
export function listLoops(loops: LoopPaths): string[] {
  return folders(loops.root).filter((id) => id.startsWith("loop-") && existsSync(loops.document(id))).sort().reverse();
}

/** Reads one source: null, and a problem that names it, when it cannot be read. */
function attempt<T>(source: string, read: () => T, problems: Problem[]): T | null {
  try {
    return read();
  } catch (error) {
    problems.push({ source, message: (error as Error).message });
    return null;
  }
}

/** The loop's documents, and whether a process runs it: the one that holds the loop's lock. */
type LoopFacts = {
  readonly document: LoopDocument;
  readonly state: LoopState | null;
  readonly control: ControlState | null;
  readonly activity: readonly ActivityLine[] | null;
  readonly held: boolean;
};

/**
 * `ended` by its document; `interrupted` when it has not ended and no process runs it; else from its flag, and from its
 * state once it is paused: `paused` when every graph waits at its pause, `pausing` while a task still runs. The state is
 * written only when it changes, so its age says nothing.
 */
export function loopStatus(document: Pick<LoopDocument, "status">, state: Pick<LoopState, "paused"> | null, control: Pick<ControlState, "paused"> | null, held: boolean): LoopStatus {
  if (document.status !== "running") return "ended";
  if (!held) return "interrupted";
  if (!(control?.paused ?? state?.paused ?? false)) return "running";
  return state?.paused === true ? "paused" : "pausing";
}

function readLoop({ loops, files }: DashboardSources, loopId: string, problems: Problem[]): LoopFacts | null {
  if (attempt(loopId, () => checkLoopId(loopId), problems) === null) return null;
  const path = loops.document(loopId);
  if (!existsSync(path)) {
    problems.push({ source: path, message: `There is no loop ${loopId}.` });
    return null;
  }
  const document = attempt(path, () => files.read(path, readLoopDocument), problems);
  if (document === null) return null;
  const folder = loops.folder(loopId);
  return {
    document,
    state: attempt(statePath(folder), () => readLoopState(folder), problems),
    control: attempt(controlPath(folder), () => readControl(folder), problems),
    activity: attempt(activityPath(folder), () => files.read(activityPath(folder), () => readActivity(folder)) ?? [], problems),
    held: attempt(loops.lock(loopId), () => exclusivelyLocked(loops.lock(loopId)), problems) ?? false,
  };
}

/** The lanes the loop runs captures on. Without a process that runs the loop none is busy, whatever its last state said. */
function lanes({ state, control, held }: LoopFacts): LaneView[] {
  return Object.entries(state?.lanes ?? {}).map(([name, lane]) => ({
    name, paused: control === null ? lane.paused : control.lanes[name]?.paused === true, busy: held ? lane.busy : null,
  }));
}

/**
 * What a task of a loop that a process runs does now. LangGraph keeps a task's interrupt until its step ends, so it says
 * nothing once the loop is unpaused: then every open task runs. While the loop pauses, a task that stopped at an interrupt
 * waits, unless a lane is busy with it; once the loop is paused, every task waits.
 */
function heldState(task: TaskView, lane: string | null, { control, state }: LoopFacts): TaskView["state"] {
  if (!(control?.paused ?? state?.paused ?? false)) return "running";
  if (state?.paused === true) return "paused";
  return lane === null ? task.state : "running";
}

/** The tasks of each graph's threads that may be running, with the lane a capture runs on; of a loop that has ended, none. */
async function openTasks(sources: DashboardSources, loopId: string | null, loop: LoopFacts | null, problems: Problem[]): Promise<TaskView[]> {
  if (loop !== null && loop.document.status !== "running") return [];
  const tasks: TaskView[] = [];
  for (const reader of sources.graphs) {
    const { kind, checkpoints } = reader.source;
    const threads = loop === null || loopId === null
      ? attempt(checkpoints, () => reader.recentThreads(recentThreads), problems) ?? []
      : kind === "loop" ? [loopId] : loop.document.threads.filter((thread) => thread.graph === kind && thread.endedUtc === null).map((thread) => thread.thread);
    for (const thread of threads) {
      try {
        tasks.push(...await reader.openTasks(thread));
      } catch (error) {
        problems.push({ source: `${checkpoints} thread ${thread}`, message: (error as Error).message });
      }
    }
  }
  // A node that runs another graph's thread stands for that thread's own tasks, which are listed when there are any.
  const own = loop === null ? tasks : tasks.map((task) => ({ ...task, hosting: tasks.some((other) => other.graph === hostedGraph(task.graph, task.node)) }));
  if (loop === null || !loop.held) return own.map((task) => ({ ...task, state: "pending" as const }));
  const busy = Object.entries(loop.state?.lanes ?? {});
  return own.map((task) => {
    const lane = busy.find(([, { busy: held }]) => held?.thread === task.thread && held.node === task.node && held.subject === task.subject)?.[0] ?? null;
    return { ...task, lane, state: heldState(task, lane, loop) };
  });
}

function threadFacts(sources: DashboardSources, threads: readonly string[], problems: Problem[]): { facts: ThreadFacts[]; unreadable: StatsInput["unreadable"] } {
  const unreadable = { triage: 0, outcome: 0 };
  const document = <T>(kind: keyof typeof unreadable, path: string, read: (path: string) => T) => {
    const before = problems.length;
    const found = attempt(path, () => sources.files.read(path, read), problems);
    if (problems.length > before) unreadable[kind]++;
    return found;
  };
  const facts = threads.map((thread): ThreadFacts => {
    const folder = sources.threadFolder(thread);
    const triage = document("triage", join(folder, "triage.json"), (path) => readDocument(path, TriageTotalsSchema).totals);
    const outcome = document("outcome", join(folder, "outcome.json"), (path) => readDocument(path, OutcomeClustersSchema));
    return { thread, triage, dispositions: outcome === null ? null : outcome.clusters.filter((cluster) => cluster.coveredBy === undefined).map((cluster) => cluster.disposition) };
  });
  return { facts, unreadable };
}

/** What the page shows: the loop (the newest unless one is named), its live tasks, and each stage's stats. */
export async function takeSnapshot(sources: DashboardSources, requested: string | null): Promise<Snapshot> {
  const problems: Problem[] = [];
  const loops = listLoops(sources.loops);
  const loopId = requested ?? loops[0] ?? null;
  const loop = loopId === null ? null : readLoop(sources, loopId, problems);
  // A loop that cannot be read is a problem, not a reason to show every thread as if there were no loop.
  const everything = loopId === null;
  const threads = loop?.document.threads ?? [];
  const tasks = everything || loop !== null ? await openTasks(sources, loopId, loop, problems) : [];
  let records: readonly StatRecord[] = [];
  try {
    records = await sources.records();
  } catch (error) {
    problems.push({ source: sources.store, message: (error as Error).message });
  }
  const inLoop = new Set(threads.map((thread) => thread.thread));
  const workflowThreads = everything ? folders(sources.threadsRoot) : threads.filter((thread) => thread.graph === "workflow").map((thread) => thread.thread);
  const { facts, unreadable } = threadFacts(sources, workflowThreads, problems);
  const stats = stageStats({
    threads: facts, unreadable,
    records: everything ? records : records.filter((record) => inLoop.has(record.threadId)),
    activity: loop?.activity ?? null,
    tunings: everything ? folders(sources.tuningCycles).length : threads.filter((thread) => thread.graph === "tuning").length,
  });
  const counted = tasks.filter((task) => !task.hosting);
  const members: Partial<Record<StageId, string[]>> = {};
  for (const reader of sources.graphs) {
    for (const [stage, nodes] of Object.entries(await reader.stageNodes()) as [StageId, string[]][]) members[stage] = [...(members[stage] ?? []), ...nodes];
  }
  const view: LoopView | null = loop === null || loopId === null ? null : {
    id: loopId, status: loopStatus(loop.document, loop.state, loop.control, loop.held), startedUtc: loop.document.startedUtc,
    ended: loop.document.status === "running" ? null : { outcome: loop.document.status, reasons: loop.document.iterations.at(-1)?.decision?.reasons ?? [] },
    paused: loop.control?.paused ?? loop.state?.paused ?? false, lanes: lanes(loop), threads,
  };
  return {
    generatedUtc: sources.now().toISOString(), loops, loop: view, live: loop?.held === true && view?.status !== "ended",
    stages: stageIds.map((id) => ({
      id, title: stageTitles[id], nodes: members[id] ?? [],
      running: counted.filter((task) => task.stage === id && task.state === "running").length,
      paused: counted.filter((task) => task.stage === id && task.state === "paused").length,
      stats: stats[id],
    })),
    tasks, problems,
  };
}

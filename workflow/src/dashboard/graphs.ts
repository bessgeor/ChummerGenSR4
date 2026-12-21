import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import type { StateSnapshot } from "@langchain/langgraph";
import { checkpointBusyTimeoutMs } from "../graph/checkpoint-database.js";
import { taskSubject } from "../loop/loop-monitor.js";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import type { RunnableConfig } from "@langchain/core/runnables";
import type { Edge, Node } from "@langchain/core/runnables/graph";
import { frameNodes, taskStage } from "./stages.js";
import type { GraphKind, StageId, TaskView } from "./snapshot.js";

type Drawable = { getGraphAsync(config: RunnableConfig & { xray?: boolean }): Promise<{ nodes: Record<string, Node>; edges: Edge[]; drawMermaid(): string }> };

/** What the dashboard needs of a compiled graph: its drawing, its stage subgraphs and a thread's state. It never invokes one. */
export type InspectableGraph = Drawable & {
  getState(config: { configurable: Record<string, unknown> }, options?: { subgraphs?: boolean }): Promise<StateSnapshot>;
  getSubgraphsAsync(): AsyncGenerator<[string, Drawable]>;
};

/** A graph of the loop: its builder, compiled with inert steps, and its checkpoint file. */
export type GraphSource = {
  readonly kind: GraphKind;
  readonly checkpoints: string;
  readonly compile: (checkpointer: SqliteSaver | undefined) => InspectableGraph;
};

/** A graph's checkpoint file opened for reading: the database, the saver and the graph compiled on it. */
type Opened = { readonly database: Database.Database; readonly saver: SqliteSaver; readonly graph: InspectableGraph };

/** The writes LangGraph keeps of a task that has not finished: what it stopped or failed with, and what it resumes with. */
const unfinishedWrites: readonly string[] = ["__error__", "__interrupt__", "__resume__", "__scheduled__"];

/** A graph of the loop for reading: its structure, and its threads once its checkpoint file exists. */
export class GraphReader {
  /** The graph without checkpoints, for its drawing and its nodes. */
  private readonly structure: InspectableGraph;
  private opened: Opened | null = null;
  private members: Promise<Partial<Record<StageId, string[]>>> | undefined;
  private drawn: Promise<string> | undefined;

  constructor(readonly source: GraphSource) {
    this.structure = source.compile(undefined);
  }

  /**
   * The checkpoint file, opened read-only at its first use after a graph created it, so a dashboard started before the
   * first loop finds it; null while there is none.
   */
  private open(): Opened | null {
    if (this.opened !== null || !existsSync(this.source.checkpoints)) return this.opened;
    const database = new Database(this.source.checkpoints, { readonly: true, fileMustExist: true, timeout: checkpointBusyTimeoutMs });
    try {
      // The saver creates its tables with its first operation; until then there is no thread, and a read-only one cannot create them.
      const tables = database.prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('checkpoints', 'writes')").pluck().get();
      if (tables !== 2) {
        database.close();
        return null;
      }
      const saver = new SqliteSaver(database);
      return this.opened = { database, saver, graph: this.source.compile(saver) };
    } catch (error) {
      database.close();
      throw error;
    }
  }

  /** LangGraph's own drawing of the compiled graph with its subgraphs drawn inside it (`xray`): each stage subgraph is a Mermaid subgraph. */
  drawing(): Promise<string> {
    this.drawn ??= this.structure.getGraphAsync({ xray: true }).then((graph) => graph.drawMermaid());
    return this.drawn;
  }

  /** The node names of the compiled graph, without LangGraph's start and end. */
  async nodes(): Promise<string[]> {
    return Object.keys((await this.structure.getGraphAsync({})).nodes).filter((node) => !frameNodes.includes(node));
  }

  /** The graph's nodes by stage, as `<graph>:<node>`: a stage subgraph's own nodes, or the graph's nodes when the whole graph is one stage. */
  stageNodes(): Promise<Partial<Record<StageId, string[]>>> {
    this.members ??= this.readStageNodes();
    return this.members;
  }

  private async readStageNodes(): Promise<Partial<Record<StageId, string[]>>> {
    const members: Partial<Record<StageId, string[]>> = {};
    const add = (stage: StageId | null, nodes: readonly string[]) => {
      if (stage !== null) members[stage] = [...(members[stage] ?? []), ...nodes.map((node) => `${this.source.kind}:${node}`)];
    };
    const subgraphs = new Map<string, Drawable>();
    for await (const [name, subgraph] of this.structure.getSubgraphsAsync()) subgraphs.set(name, subgraph);
    for (const node of await this.nodes()) {
      const subgraph = subgraphs.get(node);
      if (subgraph === undefined) add(taskStage(this.source.kind, [], node), [node]);
      else add(taskStage(this.source.kind, [node], node), Object.keys((await subgraph.getGraphAsync({})).nodes).filter((inner) => !frameNodes.includes(inner)));
    }
    return members;
  }

  /** The threads with the most recent checkpoints, newest first. */
  recentThreads(limit: number): string[] {
    const opened = this.open();
    if (opened === null) return [];
    const rows = opened.database.prepare(`SELECT thread_id, MAX(checkpoint_id) AS latest FROM checkpoints WHERE checkpoint_ns = ''
      GROUP BY thread_id ORDER BY latest DESC LIMIT ?`).all(limit) as { thread_id: string }[];
    return rows.map((row) => row.thread_id);
  }

  /**
   * The thread's tasks of its next step that have not finished: `paused` when they once stopped at an interrupt, else
   * `running`. LangGraph keeps a task's interrupt and error until its step ends, also while the task runs again, so only
   * what the task wrote says that it finished. A task that runs a subgraph, such as a stage, stands for that subgraph's
   * own open tasks, read from the subgraph's state in its namespace.
   * A pushed task's subject comes from the send its path points at in that checkpoint's pending sends.
   */
  async openTasks(thread: string): Promise<TaskView[]> {
    const opened = this.open();
    if (opened === null) return [];
    return this.tasksOf(opened, thread, await opened.graph.getState({ configurable: { thread_id: thread } }, { subgraphs: true }), []);
  }

  private async tasksOf(opened: Opened, thread: string, snapshot: StateSnapshot, path: readonly string[]): Promise<TaskView[]> {
    if (snapshot.tasks.length === 0) return [];
    const tuple = await opened.saver.getTuple(snapshot.config);
    const sends = (tuple?.checkpoint.channel_values as Record<string, unknown> | undefined)?.["__pregel_tasks"];
    const since = snapshot.createdAt ?? new Date(0).toISOString();
    const tasks: TaskView[] = [];
    for (const task of snapshot.tasks) {
      if (tuple?.pendingWrites?.some(([id, channel]) => id === task.id && !unfinishedWrites.includes(channel))) continue;
      const state = task.state !== undefined && "tasks" in task.state ? task.state
        : task.error !== undefined ? await this.failedSubgraph(opened, thread, snapshot, `${task.name}:${task.id}`) : null;
      if (state !== null) {
        tasks.push(...await this.tasksOf(opened, thread, state, [...path, task.name]));
        continue;
      }
      const at = task.path ?? [];
      const send = at[0] === "__pregel_push" && typeof at[1] === "number" && Array.isArray(sends) ? (sends[at[1]] as { args?: unknown } | undefined) : undefined;
      tasks.push({
        graph: this.source.kind, thread, path, node: task.name, stage: taskStage(this.source.kind, path, task.name),
        subject: taskSubject(send?.args), lane: null, sinceUtc: since, state: task.interrupts.length > 0 ? "paused" : "running", hosting: false,
      });
    }
    return tasks;
  }

  /** The state of the subgraph a failed task runs, which LangGraph leaves out of the task; null when the task runs none. */
  private async failedSubgraph({ saver, graph }: Opened, thread: string, parent: StateSnapshot, task: string): Promise<StateSnapshot | null> {
    const outer = parent.config.configurable?.["checkpoint_ns"] as string | undefined;
    const config = { configurable: { thread_id: thread, checkpoint_ns: outer ? `${outer}|${task}` : task } };
    return await saver.getTuple(config) === undefined ? null : graph.getState(config, { subgraphs: true });
  }

  close(): void {
    this.opened?.database.close();
    this.opened = null;
  }
}

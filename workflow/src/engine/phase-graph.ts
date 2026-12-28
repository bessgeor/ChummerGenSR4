import { join } from "node:path";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { BaseCheckpointSaver, BaseStore } from "@langchain/langgraph-checkpoint";
import type { QuotaWaiter } from "../diagnosis/quota-waiter.js";
import { threadBranches } from "../git/thread-source.js";
import {
  goalJobInputPath,
  goalPrompt,
  goalQuestionVersion,
  keepGoalJobInput,
  type EngineQuestion,
} from "../goal/goal-job-input.js";
import { runGoalJob, type GoalJobDependencies, type GoalJobRequest } from "../goal/goal-jobs.js";
import type { GoalInput } from "../goal/goal-service.js";
import type { PersonQuestion } from "../goal/intent-schemas.js";
import { recursionLimit } from "../graph/run-workflow.js";
import type { GsdPath } from "./gsd-path.js";
import { readRecords, type EngineRecords } from "./engine-records.js";
import { apart } from "./step-graph.js";

export type PhaseDependencies = GoalJobDependencies & {
  readonly engine: Pick<GsdPath, "run" | "variables" | "skill">;
  readonly quota: Pick<QuotaWaiter, "wait" | "reset" | "processId">;
  readonly checkpointer: BaseCheckpointSaver;
  readonly store: BaseStore;
};

/** What the work on every phase needs to know. */
export type PhaseWork = Pick<GoalInput, "threadId" | "options"> & {
  /** The engine's project: a worktree of the thread's repository. */
  readonly project: string;
  /** Where the harness keeps the jobs' inputs and logs. */
  readonly records: string;
  /** The measured report of the model, for the jobs' context. */
  readonly report: string;
};

/** Only a person can give what is missing. The work stays where it is until they did. */
export class PersonNeeded extends Error {}

const PhaseAnnotation = Annotation.Root({
  /** The node that is due, or `over`. */
  next: Annotation<string>(),
  /** The process that ran into a usage limit; null when nothing waits. */
  waiting: Annotation<string | null>(),
  /** The commit that is worked on. */
  head: Annotation<string>(),
  /** How often the present result was made, and what was wrong with it, for the next try. */
  tries: Annotation<number>(),
  findings: Annotation<readonly string[]>(),
  /** What a job wants to know from a person before it goes on. */
  questions: Annotation<readonly PersonQuestion[]>(),
  reason: Annotation<string | null>(),
  spentMs: Annotation<number>(),
  jobs: Annotation<readonly string[]>(),
});
export type Position = typeof PhaseAnnotation.State;
export type Change = Partial<Position>;
export type PhaseNodes = Readonly<Record<string, (position: Position) => Promise<Change>>>;

/** A result is made at most this many times before a person has to look. */
export const maximumTries = 3;

type EngineJobKind = `goal-${"inspect" | "define" | "research" | "decide" | "plan" | "challenge"}`;
export type PhaseRequest<T> = Pick<GoalJobRequest<T>, "schema" | "validate"> &
  Partial<Pick<GoalJobRequest<T>, "web">> & {
    readonly kind: EngineJobKind;
    readonly asked: EngineQuestion;
    /** What the job works on: its name in records, logs and branches. */
    readonly subject: string;
    readonly commit: string;
    /** Files for its context folder, besides the measured report. */
    readonly context?: Readonly<Record<string, string>>;
    /** Whether it writes files of the engine's records, in a copy of the project. */
    readonly writes: boolean;
  };

/** What a job answered about its subject, and the engine's records it left in its copy. */
export type Answer<T> = {
  readonly subject: string;
  readonly output: T;
  readonly written: EngineRecords;
};

/** What became of a job: its answer with the records it left, or why there is none. */
type Ran<T> = Pick<Position, "spentMs" | "jobs"> &
  (
    | (Answer<T> & { readonly end: "answer" })
    | { readonly end: "limit" }
    | { readonly end: "failed"; readonly reason: string }
  );

/** The jobs and the checkpoints that all phases before the build have in common. */
export function phaseGraph(dependencies: PhaseDependencies, work: PhaseWork, signal: AbortSignal) {
  const { engine, quota, checkpointer, store, log } = dependencies;
  const { threadId, options, project, records, report } = work;

  const over = (reason: string): Change => {
    log(`The work before the build stops: ${reason}`);
    return { next: "over", reason };
  };

  /** Has a result made again with what was wrong, or gives it up when it was made too often. */
  const sendBack = (next: string, tries: number, findings: readonly string[]): Change => {
    if (tries >= maximumTries)
      return over(`${next} was refused ${tries} times: ${findings.join("; ")}`);
    log(`Try ${tries} of ${next} is sent back with ${findings.length} findings.`);
    return { next, tries, findings };
  };

  /** Runs a job, a second time when the first one fails. */
  const run = async <T>(request: PhaseRequest<T>): Promise<Ran<T>> => {
    const { kind, asked, subject, commit, writes, schema, validate, web } = request;
    const context = { "model.json": report, ...request.context };
    const files = writes ? readRecords(project) : {};
    const branch = writes ? threadBranches.goalStep(threadId, subject) : null;
    let written: EngineRecords = {};
    const spent = { spentMs: 0, jobs: [] as string[] };
    let reason = "";
    for (let round = 0; round < 2; round++) {
      const result = await runGoalJob<T>(dependencies, store, {
        kind,
        threadId,
        options,
        subject,
        promptVersion: goalQuestionVersion(asked),
        logFolder: join(records, "logs"),
        source: { commit, branch },
        context,
        files,
        readable: writes ? [engine.skill] : [],
        ...(web === true ? { web } : {}),
        prompt: (paths) => goalPrompt(asked, context, paths),
        keep: (id) =>
          keepGoalJobInput(goalJobInputPath(records, threadId, id), id, commit, asked, {
            ...context,
            ...files,
          }),
        schema,
        validate,
        ...(writes ? { collect: (folder: string) => void (written = readRecords(folder)) } : {}),
        signal,
      });
      spent.spentMs += result.chargedMs;
      spent.jobs.push(result.recordId);
      if (result.status === "quota") return { ...spent, end: "limit" };
      quota.reset();
      if (result.status === "answered")
        return { ...spent, end: "answer", subject, output: result.output, written };
      reason = result.reason;
    }
    return { ...spent, end: "failed", reason: `the ${kind} job failed twice: ${reason}` };
  };

  /** Runs jobs side by side; `then` takes in what each answered, also when another did not. */
  const ask = async <T>(
    position: Position,
    requests: readonly PhaseRequest<T>[],
    then: (answers: readonly Answer<T>[], isWhole: boolean) => Change | Promise<Change>,
  ): Promise<Change> => {
    const ended = await Promise.all(requests.map(run<T>));
    const spent = {
      spentMs: ended.reduce((sum, item) => sum + item.spentMs, position.spentMs),
      jobs: [...position.jobs, ...ended.flatMap((item) => item.jobs)],
    };
    const isWhole = ended.every((item) => item.end === "answer");
    const change = await then(
      ended.filter((item) => item.end === "answer"),
      isWhole,
    );
    const failed = ended.find((item) => item.end === "failed");
    if (failed !== undefined) return { ...spent, ...over(failed.reason) };
    if (!isWhole) return { ...spent, waiting: quota.processId };
    return { ...spent, ...change };
  };

  const wait = async ({ waiting }: Position): Promise<Change> => {
    await quota.wait([waiting!], signal);
    return { waiting: null };
  };

  /**
   * Goes through the nodes from `first`, or on from the last checkpoint. Each may run twice.
   * `missing` is what only a person can give, null when nothing is.
   */
  const start = async (name: string, first: string, nodes: PhaseNodes) => {
    const names = Object.keys(nodes);
    const route = ({ next, waiting }: Position) =>
      waiting !== null ? "wait" : next === "over" ? END : next;
    const targets = [...names, "wait", END];
    const graph = new StateGraph(PhaseAnnotation) as StateGraph<any, Position, Change, string>;
    for (const [node, work] of Object.entries({ ...nodes, wait }))
      graph.addNode(node, work).addConditionalEdges(node, route, targets);
    graph.addConditionalEdges(START, route, targets);
    const compiled = graph.compile({ checkpointer });
    const configurable = { thread_id: `${threadId}/${name}` };
    const saved = () => apart(() => compiled.getState({ configurable }));
    const begin: Position = {
      next: first,
      waiting: null,
      head: "",
      tries: 0,
      findings: [],
      questions: [],
      reason: null,
      spentMs: 0,
      jobs: [],
    };
    try {
      const { values, next } = await saved();
      const isNew = !("next" in values);
      if (!isNew && next.length === 0) return { position: values as Position, missing: null };
      const settings = { configurable, recursionLimit, durability: "sync", signal } as const;
      const end = await apart(() => compiled.invoke(isNew ? begin : null, settings));
      return { position: end as Position, missing: null };
    } catch (error) {
      if (!(error instanceof PersonNeeded)) throw error;
      log(`The work before the build waits: ${error.message}`);
      const position = { ...begin, ...((await saved()).values as Change) };
      return { position, missing: error.message };
    }
  };

  return { over, sendBack, ask, start };
}

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CoverageOutcomeSchema } from "../coverage/coverage-report.js";
import { newThreadId } from "../graph/run-workflow.js";
import { SetupError } from "../host/setup-error.js";
import { CoverageRecordSchema } from "../loop/coverage-record.js";
import { LoopThreadSchema } from "../loop/loop-control.js";
import { threadOutcomes } from "../loop/outcome.js";
import { PublicationSchema } from "../publication/publication-document.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import { readsOldWords } from "../goal/goal-left.js";

/** Where loops keep their checkpoints and folders, relative to the repository root. */
export type LoopPaths = {
  readonly root: string;
  readonly checkpoints: string;
  /** The drawings of the graphs a loop runs, written when a loop starts. */
  readonly graphs: string;
  folder(loopId: string): string;
  document(loopId: string): string;
  /** The stop request `--stop` writes into the loop's folder. */
  stopRequest(loopId: string): string;
  /** The lock a process running the loop holds. */
  lock(loopId: string): string;
};

export function loopPaths(repositoryRoot: string): LoopPaths {
  const root = join(repositoryRoot, "out", "loop");
  return {
    root,
    checkpoints: join(root, "checkpoints.sqlite"),
    graphs: join(root, "graphs"),
    folder: (loopId) => join(root, loopId),
    document: (loopId) => join(root, loopId, "loop.json"),
    stopRequest: (loopId) => join(root, loopId, "stop"),
    lock: (loopId) => join(root, loopId, "run.lock"),
  };
}

/**
 * The loop ID a command names, as a folder of `out/loop/`: `loop-` followed by letters, digits, dots, underscores and
 * hyphens, without `..`; anything else is a setup error.
 */
export function checkLoopId(loopId: string): string {
  if (!/^loop-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(loopId) || loopId.includes("..")) throw new SetupError(`'${loopId}' is not a loop ID (loop-<time>-<suffix>).`);
  return loopId;
}

const StopRequestSchema = z.strictObject({ requestedUtc: z.string() });

/** Writes the stop request of a loop. */
export function writeStopRequest(paths: LoopPaths, loopId: string, now: Date): void {
  writeDocument(paths.stopRequest(loopId), StopRequestSchema.parse({ requestedUtc: now.toISOString() }));
}

/** Whether the loop was asked to stop. */
export function stopRequested(paths: LoopPaths, loopId: string): boolean {
  return existsSync(paths.stopRequest(loopId));
}

/** `loop-<time>-<suffix>`. */
export function newLoopId(now: Date): string {
  return newThreadId(now, "loop");
}

/** How many discoveries in a row that admit nothing end a loop when `--saturation` is not given. */
export const defaultSaturation = 2;

export const loopStatuses = ["running", "converged", "limit", "stopped", "failed"] as const;
export type LoopStatus = (typeof loopStatuses)[number];

const GoalSummarySchema = readsOldWords(z.strictObject({
  name: z.string().min(1),
  status: z.enum(["met", "unmet"]),
  reason: z.string().nullable(),
  leftBefore: z.number().int().nonnegative().nullable(),
  leftAfter: z.number().int().nonnegative().nullable(),
  promoted: z.array(z.string()),
  /** Accepted steps that did not merge, with the reason. */
  unmerged: z.record(z.string(), z.string()),
  rejected: z.array(z.string()),
  /** The met goals that steps could not be built without breaking; absent when there was none. */
  breaks: z.array(z.string()).optional(),
  /** What the cases compare with the original app, when the goal waited for that. */
  coverage: CoverageOutcomeSchema.optional(),
}));

/** What a thread changed that the next thread would see, read from its `outcome.json`. */
const ThreadSummarySchema = z.strictObject({
  outcome: z.enum(threadOutcomes),
  /** The clusters it fixed (promoted). */
  fixed: z.array(z.string()),
  /** The clusters whose fix it merged into the branch it started on. */
  merged: z.array(z.string()),
  /** Whether the merges changed the branch's tree: a fix the branch had already is merged without changing it. */
  sourceChanged: z.boolean(),
  /** The cases its discovery admitted. */
  admitted: z.array(z.string()),
  /** Whether it discovered; absent in a loop recorded before it was read, whose threads count as not discovering. */
  discovered: z.boolean().optional(),
  /** Its coverage (see `outcome.json`); absent in a loop recorded before it was read. */
  coverage: CoverageRecordSchema.nullable().optional(),
  /** Its work toward its goal; null when it did none, absent in a loop recorded before goals existed. */
  goal: GoalSummarySchema.nullable().optional(),
});
export type ThreadSummary = z.infer<typeof ThreadSummarySchema>;

const TuningStepSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("not_due"), count: z.number().int().nonnegative(), every: z.number().int().positive() }),
  /** A tuning recorded before it starts; its outcome and exit status once it ended. */
  z.strictObject({
    kind: z.literal("tuning"), tuningId: z.string().regex(/^tune-/), cycle: z.string().min(1),
    outcome: z.enum(["activated", "no_improvement", "rejected", "failed"]).nullable(), exitStatus: z.number().int().nullable(),
  }),
]);
export type TuningStep = z.infer<typeof TuningStepSchema>;

/** What the loop decided after an iteration, with why. */
const DecisionSchema = z.strictObject({
  next: z.enum(["thread", "converged", "limit", "failed", "stopped"]),
  reasons: z.array(z.string().min(1)),
  /** The goal the loop leaves unmet, with nothing more to try: it takes the next one, and this one no more. */
  left: z.string().optional(),
  /** The goal that a met one stands in the way of, and those met ones: a person has to decide. */
  blocked: z.strictObject({ goal: z.string(), by: z.array(z.string()).min(1) }).optional(),
});
export type Decision = z.infer<typeof DecisionSchema>;

const IterationSchema = z.strictObject({
  /** The workflow thread's ID, recorded before the thread starts. */
  thread: z.string().min(1),
  /** The goal the loop chose for the thread, null when none was ready; absent without `--goals`. */
  goal: z.string().nullable().optional(),
  startedUtc: z.string(),
  endedUtc: z.string().nullable(),
  exitStatus: z.number().int().nullable(),
  /** The pull requests of the fixes and of the discovered cases; absent without `--pull-requests` and until they were published. */
  publication: PublicationSchema.optional(),
  /** Null until the thread ended. */
  summary: ThreadSummarySchema.nullable(),
  /** Null until the tuning step starts. */
  tuning: TuningStepSchema.nullable(),
  decision: DecisionSchema.nullable(),
});
export type Iteration = z.infer<typeof IterationSchema>;

/** `out/loop/<loop>/loop.json`. */
export const LoopDocumentSchema = z.strictObject({
  schemaVersion: z.literal(1),
  loopId: z.string().regex(/^loop-/),
  startedUtc: z.string(),
  /**
   * The options every thread is started with, as given, the most threads the loop runs, and how many discoveries in a row
   * that admit nothing end it (absent in a loop started before it was recorded, which takes the default), and whether it
   * publishes its fixes and discovered cases as pull requests (absent when not), and whether it takes the repository's goals in
   * order (absent when not).
   */
  options: z.strictObject({ arguments: z.array(z.string()), maxRuns: z.number().int().positive().nullable(), saturation: z.number().int().positive().optional(), pullRequests: z.boolean().optional(), goals: z.boolean().optional() }),
  status: z.enum(loopStatuses),
  iterations: z.array(IterationSchema),
  /** The threads the loop ran, in the order they started: workflow threads, their discovery threads and tunings. */
  threads: z.array(LoopThreadSchema),
});
export type LoopDocument = z.infer<typeof LoopDocumentSchema>;

/** What the loop graph keeps of `loop.json`: everything but its threads, which the loop learns from the graphs it runs. */
export type LoopProgress = Omit<LoopDocument, "threads">;

export function writeLoopDocument(path: string, document: LoopDocument): void {
  writeDocument(path, LoopDocumentSchema.parse(document));
}

export function readLoopDocument(path: string): LoopDocument {
  return readDocument(path, LoopDocumentSchema);
}

/** The thread that ended last in the folder's other loops, or null; a loop whose record cannot be read has none. */
export function earlierThread(paths: LoopPaths, loopId: string): string | null {
  if (!existsSync(paths.root)) return null;
  let last: { readonly thread: string; readonly ended: number } | null = null;
  for (const name of readdirSync(paths.root)) {
    if (name === loopId || !name.startsWith("loop-") || !existsSync(paths.document(name))) continue;
    let iterations: LoopDocument["iterations"];
    try {
      iterations = readLoopDocument(paths.document(name)).iterations;
    } catch {
      continue;
    }
    for (const { thread, endedUtc } of iterations) {
      const ended = endedUtc === null ? Number.NaN : Date.parse(endedUtc);
      if (ended > (last?.ended ?? -Infinity)) last = { thread, ended };
    }
  }
  return last?.thread ?? null;
}

/** The fields of a thread's `outcome.json` the loop reads. */
const OutcomeSchema = z.looseObject({
  outcome: z.enum(threadOutcomes),
  clusters: z.array(z.looseObject({ clusterId: z.string(), disposition: z.string() })),
  merge: z.looseObject({
    before: z.string().nullable(),
    after: z.string().nullable(),
    fixes: z.array(z.looseObject({ clusterId: z.string(), status: z.string(), mergeCommit: z.string().nullable() })),
  }).nullable(),
  discovery: z.looseObject({ admitted: z.array(z.string()) }).nullable(),
  /** Absent in an outcome written before coverage was recorded. */
  coverage: CoverageRecordSchema.nullable().optional(),
  /** Absent in an outcome written before goals existed. */
  goal: GoalSummarySchema.nullable().optional(),
});

/**
 * What a finished thread changed, from its `outcome.json`, with `treeOf` giving a commit's tree: the merges changed the
 * source when the branch's tree after them differs from the one before. A thread run without `--only` always concludes,
 * so a thread that finished without its `outcome.json` is a setup error.
 */
export function readThreadSummary(threadId: string, threadFolder: string, treeOf: (commit: string) => string): ThreadSummary {
  const path = join(threadFolder, "outcome.json");
  if (!existsSync(path)) throw new SetupError(`Thread ${threadId} finished without its outcome.json (${path}).`);
  const document = readDocument(path, OutcomeSchema);
  const merge = document.merge;
  return {
    outcome: document.outcome,
    fixed: document.clusters.filter((end) => end.disposition === "fixed").map((end) => end.clusterId),
    merged: (merge?.fixes ?? []).filter((fix) => fix.status === "merged").map((fix) => fix.clusterId),
    sourceChanged: merge?.before != null && merge.after != null && merge.before !== merge.after && treeOf(merge.before) !== treeOf(merge.after),
    admitted: [...(document.discovery?.admitted ?? [])],
    discovered: document.discovery !== null,
    coverage: document.coverage ?? null,
    goal: document.goal ?? null,
  };
}

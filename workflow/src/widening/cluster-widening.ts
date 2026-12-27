import type { CheckExecution } from "../repair/cluster-repair.js";
import type { ClearedRow, Finding } from "./attribution.js";
import type { ClusterScope, LevelName } from "./ladder.js";

/** One level of a widening: what it captured, its execution outcome apart from its findings, and its verdict. */
export type LevelResult = {
  readonly level: LevelName;
  readonly cases: readonly string[];
  /** The captures of the level, or null for every capture of its cases. */
  readonly captures: readonly string[] | null;
  /** The level's run, or null when it had no case to capture. */
  readonly run: CheckExecution | null;
  /** The capture of the accepted build for rows without a baseline, or null when none was needed. */
  readonly baseline: CheckExecution | null;
  /** The repeated captures of the rows that would have failed the level, those with execution failures included; absent in a level stored before levels had retakes. */
  readonly retakes?: readonly CheckExecution[];
  /** Every row of the level that is not within the threshold, attributed. */
  readonly findings: readonly Finding[];
  readonly outcome: "passed" | "failed" | "nothing-new";
  readonly reason: string | null;
  /** Whether the level failed because its run or its baseline capture had execution failures. */
  readonly executionFailure: boolean;
};

/** Where a rejected widening stopped. */
export type WideningStage = "apply" | "build" | LevelName | "promote";

export type WideningStatus =
  /** The widened candidate is not built yet. */
  | "pending"
  /** Built; the next level is due. */
  | "widening"
  /** Every level passed; the promotion is due. */
  | "verified"
  /** The patch did not apply, the build failed or a level failed; the rollback is due. */
  | "failed"
  | "promoted"
  | "rejected"
  /** Not widened: a fix promoted before it already makes every capture of the cluster match. */
  | "covered";

/** Where one passed repair attempt's widening stands; checkpointed with the thread. */
export type ClusterWidening = {
  readonly clusterId: string;
  readonly attempt: number;
  /** The repair record of the widened try: the attempt's, or its selected try's when it made several. */
  readonly recordId: string;
  /** The attempt's repair archive. */
  readonly archive: string;
  /** The try the attempt selected, the only one widened, and how many tries it made; absent for an archive written before attempts had tries. */
  readonly selectedTry?: number;
  readonly tries?: number;
  /** `widening/<cluster>/attempt-<n>/` in the thread's folder: the widened source and build, and `widening.json`; every attempt keeps its own folder. */
  readonly folder: string;
  readonly scope: ClusterScope;
  /** The cluster's members as `case/capture`. */
  readonly targets: readonly string[];
  readonly status: WideningStatus;
  readonly build: { readonly status: number; readonly durationMs: number } | null;
  readonly levels: readonly LevelResult[];
  readonly rejection: { readonly stage: WideningStage; readonly reason: string; readonly executionFailure: boolean } | null;
  /** The fix commit of a promoted widening; for a covered one that of the fix that covers it. */
  readonly commit: string | null;
  /** For a covered widening: the cluster whose promoted fix showed every capture of this one matching. */
  readonly coveredBy?: string;
  /** For a step toward a goal instead of a repair attempt: what its commit says, and the commit whose tree it accepts. Its archive holds no attempt. */
  readonly goal?: { readonly name: string; readonly title: string; readonly summary: string; readonly commit: string };
};

/** The source accepted so far in the thread, which the next widening starts from. */
export type AcceptedState = {
  /** The accepted branch's name, `accepted/<thread>`. */
  readonly branch: string;
  /** The commit the thread's snapshot was taken on. */
  readonly base: string;
  /** The thread's source commit, where the first widening starts; absent in a thread stored before widening worked in worktrees. */
  readonly sourceCommit?: string;
  /** The branch's commit, or null until the first promotion. */
  readonly commit: string | null;
  /** The folder whose compiled folders are the accepted source; the build needs every one. */
  readonly source: string;
  /** The folder whose `bin/` holds the accepted build, or null until one is needed. */
  readonly build: string | null;
  /** Capture runs of the accepted source, oldest first: the baseline of attribution. */
  readonly baselineRuns: readonly string[];
  /** The retake rows that cleared findings of the promoted attempt's levels: baselines in the place of the level rows with the one-offs. */
  readonly clearedRows?: readonly ClearedRow[];
  readonly promoted: readonly string[];
};

export type WideningUpdate = { readonly clusterId: string } & Partial<Omit<ClusterWidening, "clusterId">>;

const final: readonly WideningStatus[] = ["promoted", "rejected", "covered"];

/** Merges widening updates by cluster; each update replaces the fields it names, and null removes the cluster's widening. */
export function mergeWidenings(current: Readonly<Record<string, ClusterWidening>>, update: Readonly<Record<string, WideningUpdate | null>>): Record<string, ClusterWidening> {
  const merged: Record<string, ClusterWidening> = { ...current };
  for (const [id, change] of Object.entries(update)) {
    if (change === null) {
      delete merged[id];
      continue;
    }
    const existing = merged[id];
    if (existing === undefined && (change.status === undefined || change.archive === undefined)) throw new Error(`A partial update for widening ${id}, which the thread does not have.`);
    merged[id] = { ...(existing ?? {}), ...change } as ClusterWidening;
  }
  return merged;
}

export type WideningRoute =
  | { readonly kind: "widen" | "promote" | "roll_back"; readonly clusterId: string }
  | { readonly kind: "end" };

/** One widening at a time, in cluster ID order: the first that is not final decides the next step. */
export function nextWideningRoute(widenings: Readonly<Record<string, ClusterWidening>>): WideningRoute {
  const current = Object.values(widenings).filter((item) => !final.includes(item.status))
    .sort((left, right) => (left.clusterId < right.clusterId ? -1 : left.clusterId > right.clusterId ? 1 : 0))[0];
  if (current === undefined) return { kind: "end" };
  switch (current.status) {
    case "verified": return { kind: "promote", clusterId: current.clusterId };
    case "failed": return { kind: "roll_back", clusterId: current.clusterId };
    default: return { kind: "widen", clusterId: current.clusterId };
  }
}

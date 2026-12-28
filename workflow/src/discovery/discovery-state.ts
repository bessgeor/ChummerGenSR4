import { Annotation } from "@langchain/langgraph";
import type { AgentFailureKind } from "../agents/agent-job.js";
import type { AgentSettings } from "../agents/agent-settings.js";
import type { JobAnswer, QuotaWaitMark } from "../diagnosis/cluster-diagnosis.js";
import type { OutOfReach } from "../loop/coverage-record.js";
import type { Attempt } from "./attempts-document.js";
import type { RunOptions } from "../options/run-options.js";
import type { InputFingerprints } from "../steps/input-fingerprints.js";
import type { DispatchedTuning } from "../tuning/tuning.js";
import type { Ranking, RankOutput, ScenarioOutput } from "./job-schemas.js";
import type { ScenarioProof } from "./proof.js";
import type { WrittenAhead } from "./ahead.js";

/** Everything a discovery thread runs with; stored in its state so a resumed thread uses the same options. */
export type DiscoveryOptions = {
  /** The goal the discovery works for, or null for none; absent when it was started by hand or before this was kept. */
  readonly goal?: string | null;
  /** The finished workflow thread whose inventory is the baseline. */
  readonly from: string;
  readonly caseFile: string;
  readonly settingsOverlay: string | null;
  readonly threshold: number | null;
  readonly canonicalCache: string | null;
  readonly canonicalCacheSource: RunOptions["canonicalCacheSource"];
  /** How many targets get a scenario job. */
  readonly targets: number;
  /** The targets named with `--target`: only they are ranked and selected; absent when none was named. */
  readonly onlyTargets?: readonly string[];
  /** The fixture case named with `--case`: the only one the contexts show, so every plan uses it; absent when none was named. */
  readonly onlyCase?: string;
  /**
   * Set when the baseline has differences left: a scenario is then admitted only for what it proved, since a difference of
   * its own is probably one of those and would admit every scenario that shows it. Absent otherwise.
   */
  readonly provenOnly?: true;
  /** Set for a thread that only writes the scenarios another one will run: it neither builds nor captures nor registers. */
  readonly ahead?: true;
  readonly unattended: boolean;
  readonly agents: AgentSettings;
  readonly certificates: string;
  /** The active tuning configurations when the thread started; absent in a thread stored before tuning existed, which uses none. */
  readonly tuning?: DispatchedTuning;
};

/** Where one model job stands: its answer, a usage-limit wait, a failure, or a budget that was spent before it could start. */
export type JobState<T> = {
  readonly status: "pending" | "done" | "failed" | "budget_exhausted";
  readonly answer: JobAnswer<T> | null;
  readonly waiting: QuotaWaitMark | null;
  readonly failure: { readonly kind: Exclude<AgentFailureKind, "quota_exhausted" | "infra" | "timeout">; readonly message: string } | null;
  /** Every record of the job, failed and quota attempts included. */
  readonly records: readonly string[];
};

export function pendingJob<T>(): JobState<T> {
  return { status: "pending", answer: null, waiting: null, failure: null, records: [] };
}

/** What `prepare` found and wrote: the baseline, the guards' identities, the targets and the rank context. */
export type Prepared = {
  readonly baselineFolder: string;
  /** The SHA-256 of the baseline's source inventory and coverage manifest, which later nodes must find unchanged. */
  readonly baselineDigest: { readonly inventory: string; readonly manifest: string };
  readonly sourceSha256: string;
  readonly candidateSha256: string;
  readonly candidateSource: string;
  /** The fixture case file's SHA-256: the contexts describe its cases, so it must not change while the thread runs. */
  readonly caseFileSha256: string;
  /** Null in a thread that writes ahead, which builds no tools. */
  readonly fingerprints: InputFingerprints | null;
  readonly targetsPath: string;
  readonly targets: number;
  /** The source snapshot the jobs read; null when there was no target. */
  readonly snapshot: { readonly folder: string; readonly identity: string; readonly commit: string } | null;
  readonly rankContext: { readonly folder: string; readonly hash: string } | null;
  readonly registryEntries: number;
  readonly coverageBefore: Coverage;
  /** The targets document's bindings out of reach; absent in a thread prepared before they were recorded. */
  readonly outOfReach?: OutOfReach;
  /**
   * The baseline's targets the registry had proved in full for this source, which the targets document leaves out; absent in
   * a thread prepared before they were recorded.
   */
  readonly coveredTargets?: readonly string[];
  /** What was written ahead for this thread; absent when nothing was. */
  readonly ahead?: WrittenAhead;
  /**
   * The verdicts of earlier rank jobs that still hold, by target ID; their targets are not in the sealed rank context. Absent when
   * none holds, and in a thread prepared before verdicts were kept.
   */
  readonly carried?: Readonly<Record<string, CarriedVerdict>>;
  /**
   * The key each verdict of this thread's rank is stored under, by target ID: of what the job that judged it saw. Absent in a
   * thread prepared before verdicts were kept, which stores none.
   */
  readonly rankKeys?: Readonly<Record<string, string>>;
};

/** A verdict taken over from an earlier rank job, with the target's attempts as this thread found them. */
export type CarriedVerdict = {
  readonly ranking: Ranking;
  readonly recordId: string;
  readonly judgedUtc: string;
  readonly attempts: readonly Attempt[];
};

export type Coverage = { readonly controls: { readonly active: number; readonly observed: number }; readonly interactions: { readonly active: number; readonly exercised: number } };

/** One selected target's scenario: its job, then its validation and the case it ran as. */
export type ScenarioJob = JobState<ScenarioOutput> & {
  readonly targetId: string;
  /** Its place among the selected targets, from 1; its context is `scenario-<index>/`. */
  readonly index: number;
  readonly contextFolder: string;
  readonly contextHash: string;
  readonly ranking: Ranking;
  /** Null until validated; empty for a valid plan. */
  readonly validation: readonly string[] | null;
  /** The generated case name and scenario name of a valid plan. */
  readonly case: string | null;
  readonly scenario: string | null;
};

export type ScenarioUpdate = { readonly targetId: string } & Partial<Omit<ScenarioJob, "targetId">>;

/** Merges scenario updates by target; each update replaces the fields it names. */
export function mergeScenarios(current: Readonly<Record<string, ScenarioJob>>, update: Readonly<Record<string, ScenarioUpdate>>): Record<string, ScenarioJob> {
  const merged: Record<string, ScenarioJob> = { ...current };
  for (const [id, change] of Object.entries(update)) {
    const existing = merged[id];
    if (existing === undefined && (change.contextFolder === undefined || change.status === undefined || change.ranking === undefined)) {
      throw new Error(`A partial update for target ${id}, which has no scenario.`);
    }
    merged[id] = { ...(existing ?? (change as ScenarioJob)), ...change } as ScenarioJob;
  }
  return merged;
}

/** The scenario capture run: its folder, its execution outcome apart from its visual result. */
export type Execution = {
  readonly runFolder: string;
  readonly runId: string;
  readonly status: 0 | 1 | 2;
  readonly coverageValid: boolean;
  readonly invalidReasons: readonly string[];
  readonly failures: number;
  readonly rows: { readonly passed: number; readonly failed: number };
  readonly cases: readonly string[];
};

/** What `register` decided: each executed scenario's proof, the admissions and the scenario run's manifest. */
export type Registered = {
  readonly proofs: Readonly<Record<string, ScenarioProof>>;
  readonly admitted: readonly string[];
  readonly duplicates: readonly string[];
  readonly manifestPath: string | null;
  readonly registryEntries: number;
  /**
   * The attempts file and, by the rank's targets and the attempts after this step, apart from each other: those not infeasible
   * without an attempt, those not infeasible with one, and those ranked infeasible; absent in a thread registered before attempts
   * were recorded.
   */
  readonly attempts?: { readonly path: string; readonly feasibleUntried: readonly string[]; readonly tried: readonly string[]; readonly infeasible: readonly string[] };
  /**
   * The baseline's targets the registry has proved in full for this source after this step, those of `Prepared` among them;
   * absent in a thread prepared or registered before they were recorded.
   */
  readonly coveredTargets?: readonly string[];
};

/** The thread's document and exit status, once it concluded. */
export type Concluded = { readonly path: string; readonly exitStatus: number; readonly lines: readonly string[] };

/** The checkpointed state of one discovery thread. */
export const DiscoveryState = Annotation.Root({
  threadId: Annotation<string>(),
  options: Annotation<DiscoveryOptions>(),
  startedUtc: Annotation<string>(),
  prepared: Annotation<Prepared | null>(),
  rankJob: Annotation<JobState<RankOutput>>(),
  /** The selected target IDs in order, once `select` ran. */
  selected: Annotation<string[] | null>(),
  scenarios: Annotation<Record<string, ScenarioJob>, Record<string, ScenarioUpdate>>({ reducer: mergeScenarios, default: () => ({}) }),
  /** Model time of the thread's finished jobs, in milliseconds; quota waits are never added. */
  agentMilliseconds: Annotation<number>({ reducer: (current, update) => current + update, default: () => 0 }),
  execution: Annotation<Execution | null>(),
  registered: Annotation<Registered | null>(),
  concluded: Annotation<Concluded | null>(),
});

export type DiscoveryStateValue = typeof DiscoveryState.State;

/** The payload `Send` gives a scenario job node: the state plus its target. */
export type TargetTask = DiscoveryStateValue & { readonly targetId: string };

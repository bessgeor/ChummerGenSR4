import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { EvalRecord } from "../evals/eval-record.js";
import { evaluatedJobKinds, type EvaluatedJobKind } from "../evals/evaluated-job-kinds.js";
import { metrics } from "../evals/metrics.js";
import { datasetNamePattern } from "../evals/dataset.js";
import { acquireExclusiveLock } from "../host/exclusive-lock.js";
import { SetupError } from "../host/setup-error.js";
import type { Profile } from "../options/profile.js";
import { readDocument } from "../steps/read-document.js";
import { writeDocument } from "../steps/write-document.js";
import type { Exposure } from "./holdout.js";
import { measurableRecords, selectedItems, type CanBeFrozen } from "./auto-dataset.js";

/** When and how `tune auto` tunes a job kind: the profile's `autoTuning` with its defaults. */
const AutoTuningSettingsSchema = z.strictObject({
  every: z.number().int().positive(),
  dataset: z.string().regex(datasetNamePattern),
  minPass: z.number().min(0).max(1),
  candidates: z.number().int().min(1).max(3),
  /** What its cycles measure; the job kind's first metric when absent. */
  metric: z.enum(metrics).optional(),
  /** The least pairs of test items a candidate is activated on, and then only on a clear gain; the cycle's rules alone when absent. */
  minPairs: z.number().int().positive().optional(),
});
export type AutoTuningSettings = z.infer<typeof AutoTuningSettingsSchema>;

export const autoTuningDefaults: AutoTuningSettings = { every: 12, dataset: "auto-hypothesis", minPass: 0.5, candidates: 1, minPairs: 8 };

export function resolveAutoTuning(profile: Profile["autoTuning"]): AutoTuningSettings {
  return {
    every: profile?.every ?? autoTuningDefaults.every, dataset: profile?.dataset ?? autoTuningDefaults.dataset,
    minPass: profile?.minPass ?? autoTuningDefaults.minPass, candidates: profile?.candidates ?? autoTuningDefaults.candidates,
    ...(autoTuningDefaults.minPairs === undefined ? {} : { minPairs: autoTuningDefaults.minPairs }),
  };
}

type OtherJobKind = Exclude<EvaluatedJobKind, "hypothesis">;
export type OtherAutoTunings = Partial<Readonly<Record<OtherJobKind, AutoTuningSettings>>>;

/**
 * The other job kinds' defaults. Discovery's are measured by `reached`, which needs no capture: an answer passes when it is
 * valid and does all that the proven plan did, or takes a proven target first, so that aiming lower does not win. It compares
 * with one known plan, so a good answer can miss it and the rate to certify is lower. Discovery makes many scenarios, so its
 * tuning waits for more of them.
 */
export const otherAutoTuningDefaults: Readonly<Record<OtherJobKind, AutoTuningSettings>> = {
  challenge: { every: 12, dataset: "auto-challenge", minPass: 0.5, candidates: 1, minPairs: 8 },
  rank: { every: 24, dataset: "auto-rank", minPass: 0.3, candidates: 1, metric: "reached", minPairs: 8 },
  scenario: { every: 60, dataset: "auto-scenario", minPass: 0.3, candidates: 1, metric: "reached", minPairs: 8 },
};

export function resolveOtherAutoTunings(profile: Profile["autoTuning"]): OtherAutoTunings {
  return Object.fromEntries((["challenge", "rank", "scenario"] as const).flatMap((jobKind) => {
    const own = profile?.[jobKind];
    if (own === false) return [];
    const given = Object.fromEntries(Object.entries(own ?? {}).filter(([, value]) => value !== undefined));
    return [[jobKind, { ...otherAutoTuningDefaults[jobKind], ...given }]];
  }));
}

const AutoTuningEntrySchema = z.strictObject({
  tuningId: z.string().regex(/^tune-/),
  /** Absent for a tuning of the hypothesis prompt. */
  jobKind: z.enum(evaluatedJobKinds).optional(),
  startedUtc: z.string(),
  /** Started by `--force`, whatever the count. */
  forced: z.boolean(),
  /** The records it counted when it started. */
  records: z.array(z.string().min(1)),
  /**
   * The settings it started with: a tuning continued later keeps them, whatever the profile says by then. A tuning recorded
   * before settings were kept has none, and takes the profile's when it is continued.
   */
  settings: AutoTuningSettingsSchema.optional(),
  /** The folder of the dataset version it freezes, recorded before the freeze. */
  dataset: z.string().min(1).nullable(),
  cycle: z.string().min(1).nullable(),
  /** The branch its cycle worked on, the commit of its files there, and the merge commit on the branch it started from. */
  branch: z.string().min(1).nullable(),
  commit: z.string().min(1).nullable(),
  merge: z.string().min(1).nullable(),
  outcome: z.enum(["activated", "no_improvement", "rejected", "failed"]).nullable(),
  finishedUtc: z.string().nullable(),
});
export type AutoTuningEntry = z.infer<typeof AutoTuningEntrySchema>;

/** `out/evals/tuning/auto.json`: the records automatic tunings counted, the finished tunings and the one in progress. */
export const AutoTuningStateSchema = z.strictObject({
  schemaVersion: z.literal(1),
  counted: z.array(z.string().min(1)),
  tunings: z.array(AutoTuningEntrySchema),
  current: AutoTuningEntrySchema.nullable(),
});
export type AutoTuningState = z.infer<typeof AutoTuningStateSchema>;

export function autoTuningPath(evalsFolder: string): string {
  return join(evalsFolder, "tuning", "auto.json");
}

/** The state; before the first automatic tuning, nothing counted and nothing in progress. */
export function readAutoTuning(evalsFolder: string): AutoTuningState {
  const path = autoTuningPath(evalsFolder);
  if (!existsSync(path)) return { schemaVersion: 1, counted: [], tunings: [], current: null };
  return readDocument(path, AutoTuningStateSchema);
}

export function newTuningId(now: Date): string {
  return `tune-${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "")}-${randomBytes(4).toString("hex")}`;
}

const countedId = (record: EvalRecord): string => (record.jobKind === "hypothesis" ? record.recordId : `${record.jobKind}:${record.recordId}`);

/** The IDs of the measurable records of a job kind that no automatic tuning counted, in order. IDs repeat between job kinds, so the others' name theirs. */
export async function newRecords(store: BaseStore, jobKind: EvaluatedJobKind, counted: ReadonlySet<string>): Promise<string[]> {
  return [...new Set((await measurableRecords(store, jobKind)).map(countedId).filter((id) => !counted.has(id)))].sort();
}

export const newHypothesisRecords = (store: BaseStore, counted: ReadonlySet<string>): Promise<string[]> => newRecords(store, "hypothesis", counted);

export type AutoTuningDependencies = {
  readonly store: BaseStore;
  readonly evalsFolder: string;
  readonly now: () => Date;
  readonly newTuningId: (now: Date) => string;
  /** The other job kinds that are tuned. */
  readonly others?: OtherAutoTunings;
  /** Tells whether a freeze can take a record; asked once enough records make a tuning due. Every record can be when absent. */
  readonly frozenCheck?: () => Promise<CanBeFrozen>;
  /** The candidates that have seen test items so far; none when absent. */
  readonly exposures?: () => readonly Exposure[];
  readonly log?: (line: string) => void;
};

/** What the trigger finds. */
export type AutoTuningTrigger =
  | { readonly kind: "not_due"; readonly jobKind: EvaluatedJobKind; readonly count: number; readonly every: number }
  | { readonly kind: "due"; readonly jobKind: EvaluatedJobKind; readonly records: readonly string[]; readonly every: number; readonly forced: boolean; readonly settings: AutoTuningSettings }
  | { readonly kind: "in_progress"; readonly tuning: AutoTuningEntry };

/**
 * Counts the new records: a tuning in progress comes first, nothing is counted while one is; else the tuning of the job kind
 * with the most new records for its `every` is `due` when they reach it. `only` looks at one job kind; `force` starts it, or
 * the hypothesis prompt's, whatever the count. Records that no freeze can take any more are marked as counted, once enough
 * records make their tuning due: they would make each later one due for nothing.
 */
export async function checkAutoTuning(dependencies: AutoTuningDependencies, settings: AutoTuningSettings, force: boolean, only: EvaluatedJobKind | null = null): Promise<AutoTuningTrigger> {
  const state = readAutoTuning(dependencies.evalsFolder);
  if (state.current !== null) return { kind: "in_progress", tuning: state.current };
  const counted = new Set(state.counted);
  const { others } = dependencies;
  const all: Partial<Record<EvaluatedJobKind, AutoTuningSettings>> = { hypothesis: settings, ...others };
  const asked = only ?? (force ? "hypothesis" : null);
  if (asked !== null && all[asked] === undefined) throw new SetupError(`The profile's autoTuning turns the ${asked} prompt's off.`);
  const counts = [];
  let canBeFrozen: CanBeFrozen | null = null;
  for (const jobKind of evaluatedJobKinds.filter((item) => all[item] !== undefined && (asked === null || item === asked))) {
    const { every } = all[jobKind]!;
    let records = await newRecords(dependencies.store, jobKind, counted);
    if (dependencies.frozenCheck !== undefined && (records.length >= every || force)) {
      canBeFrozen ??= await dependencies.frozenCheck();
      const measurable = await measurableRecords(dependencies.store, jobKind);
      const usable = new Set(measurable.filter((record) => !counted.has(countedId(record)) && canBeFrozen!(record)).map(countedId));
      const lost = records.filter((id) => !usable.has(id));
      if (lost.length > 0) {
        dependencies.log?.(`Automatic tuning: ${lost.length} ${jobKind} records are not counted: their contexts are gone or changed, or their hypothesis is unknown.`);
        markCounted(dependencies.evalsFolder, lost);
      }
      records = records.filter((id) => usable.has(id));
      // An empty dataset cannot be frozen, and a tuning that began would meet that again at each continuation.
      const { items } = selectedItems(measurable, dependencies.exposures?.() ?? [], canBeFrozen);
      if (items.development + items.test === 0) {
        if (force) throw new SetupError(`No ${jobKind} record can be used for a dataset; there is nothing to freeze.`);
        if (records.length > 0) dependencies.log?.(`Automatic tuning: enough candidates have seen the items of every ${jobKind} record; waiting for new ones.`);
        records = [];
      }
    }
    counts.push({ jobKind, records, every });
  }
  const most = counts.reduce((left, right) => (right.records.length / right.every > left.records.length / left.every ? right : left));
  if (most.records.length < most.every && !force) return { kind: "not_due", jobKind: most.jobKind, count: most.records.length, every: most.every };
  return { kind: "due", jobKind: most.jobKind, records: most.records, every: most.every, forced: force, settings: all[most.jobKind]! };
}

function markCounted(evalsFolder: string, ids: readonly string[]): void {
  withAutoTuningLock(evalsFolder, () => {
    const state = readAutoTuning(evalsFolder);
    writeDocument(autoTuningPath(evalsFolder), AutoTuningStateSchema.parse({ ...state, counted: [...new Set([...state.counted, ...ids])] }));
  });
}

/** Runs `action` holding the exclusive lock on the lock database of `auto.json`. */
function withAutoTuningLock<T>(evalsFolder: string, action: () => T): T {
  const path = autoTuningPath(evalsFolder);
  const release = acquireExclusiveLock(`${path}.lock`, `Another tune auto is changing ${path}`);
  try {
    return action();
  } finally {
    release();
  }
}

/**
 * Runs `action`, which starts or continues an automatic tuning, holding a lock database apart from the state's, so two
 * `tune auto` never run a tuning at the same time.
 */
export async function withAutoTuningRun<T>(evalsFolder: string, action: () => Promise<T>): Promise<T> {
  const release = acquireExclusiveLock(`${autoTuningPath(evalsFolder)}.run.lock`, "Another tune auto runs an automatic tuning");
  try {
    return await action();
  } finally {
    release();
  }
}

/**
 * Records a tuning in progress that counts `records`, so records added while it runs count toward the next one. The state
 * is read and written under a lock, so of two overlapping starts one records its tuning and the other is refused. A
 * tuning already in progress is a conflict, not replaced, and so are records that another tuning counted since the trigger.
 */
export function startAutoTuning(dependencies: AutoTuningDependencies, due: Extract<AutoTuningTrigger, { kind: "due" }>): AutoTuningEntry {
  return withAutoTuningLock(dependencies.evalsFolder, () => recordStart(dependencies, due));
}

function recordStart(dependencies: AutoTuningDependencies, due: Extract<AutoTuningTrigger, { kind: "due" }>): AutoTuningEntry {
  const state = readAutoTuning(dependencies.evalsFolder);
  const now = dependencies.now();
  const tuningId = dependencies.newTuningId(now);
  // A start repeated under the same tuning ID (its node interrupted after it wrote the state) finds its own tuning.
  if (state.current?.tuningId === tuningId) return state.current;
  if (state.current !== null) throw new SetupError(`The automatic tuning ${state.current.tuningId} is in progress in ${autoTuningPath(dependencies.evalsFolder)}.`);
  const counted = new Set(state.counted);
  if (due.records.some((id) => counted.has(id))) {
    throw new SetupError(`Another automatic tuning counted some of these records in ${autoTuningPath(dependencies.evalsFolder)}; run tune auto again.`);
  }
  const tuning: AutoTuningEntry = {
    tuningId, ...(due.jobKind === "hypothesis" ? {} : { jobKind: due.jobKind }), startedUtc: now.toISOString(), forced: due.forced, records: [...due.records], settings: due.settings,
    dataset: null, cycle: null, branch: null, commit: null, merge: null, outcome: null, finishedUtc: null,
  };
  writeDocument(autoTuningPath(dependencies.evalsFolder), AutoTuningStateSchema.parse({ ...state, counted: [...state.counted, ...due.records], current: tuning }));
  return tuning;
}

/** The tuning in progress, which must be `tuningId`. */
export function currentTuning(evalsFolder: string, state: AutoTuningState, tuningId: string): AutoTuningEntry {
  if (state.current?.tuningId !== tuningId) {
    throw new SetupError(`The automatic tuning ${tuningId} is not the one in progress in ${autoTuningPath(evalsFolder)} (${state.current?.tuningId ?? "none"}).`);
  }
  return state.current;
}

/** Records the dataset, the cycle, the branch, the commit or the merge of the tuning in progress, under the state's lock. */
export function recordAutoTuning(evalsFolder: string, tuningId: string, fields: Partial<Pick<AutoTuningEntry, "dataset" | "cycle" | "settings" | "branch" | "commit" | "merge">>): AutoTuningEntry {
  return withAutoTuningLock(evalsFolder, () => {
    const state = readAutoTuning(evalsFolder);
    const tuning = { ...currentTuning(evalsFolder, state, tuningId), ...fields };
    writeDocument(autoTuningPath(evalsFolder), AutoTuningStateSchema.parse({ ...state, current: tuning }));
    return tuning;
  });
}

/**
 * Ends the tuning in progress with its cycle's outcome: it moves to `tunings`, and nothing is in progress. A tuning that
 * already ended (its node interrupted after it wrote the state) is returned as it is.
 */
export function finishAutoTuning(evalsFolder: string, tuningId: string, outcome: NonNullable<AutoTuningEntry["outcome"]>, now: Date): AutoTuningEntry {
  return withAutoTuningLock(evalsFolder, () => {
    const state = readAutoTuning(evalsFolder);
    const ended = state.tunings.find((tuning) => tuning.tuningId === tuningId);
    if (ended !== undefined) return ended;
    const tuning: AutoTuningEntry = { ...currentTuning(evalsFolder, state, tuningId), outcome, finishedUtc: now.toISOString() };
    writeDocument(autoTuningPath(evalsFolder), AutoTuningStateSchema.parse({ ...state, tunings: [...state.tunings, tuning], current: null }));
    return tuning;
  });
}
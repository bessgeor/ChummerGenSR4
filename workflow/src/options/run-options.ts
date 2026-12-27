import { join, resolve } from "node:path";
import { resolveAgentSettings, type AgentSettings } from "../agents/agent-settings.js";
import { fixtureCaseFile } from "../cases/case-plan.js";
import { isRegistryCaseFile, registryPaths } from "../discovery/registry.js";
import { workflowPaths } from "../paths.js";
import { SetupError } from "../host/setup-error.js";
import { partialSuite, type Arguments, type NodeName } from "./arguments.js";
import {
  coverageFolder,
  wasCompared,
  wasMet,
} from "../coverage/coverage-goal.js";
import { wasGoalMet } from "../goal/goals-here.js";
import { GoalFileSchema, readGoalFile, type CoverageGoal, type GoalFile } from "../goal/goal-file.js";
import { readDispatchedTuning } from "../tuning/active-configuration.js";
import { dispatchedJobKinds, type DispatchedTuning } from "../tuning/tuning.js";
import { localDataFolder, type Environment, type Profile } from "./profile.js";

/** Everything a thread runs with; stored in the thread's state so a resumed thread uses the same options. */
export type RunOptions = {
  readonly caseFile: string;
  readonly cases: readonly string[];
  readonly captures: readonly string[];
  readonly settingsOverlay: string | null;
  readonly threshold: number | null;
  /** The canonical cache folder, or null when every canonical side runs live. */
  readonly canonicalCache: string | null;
  readonly canonicalCacheSource: "option" | "environment" | "profile" | "default" | "off";
  readonly noOcr: boolean;
  readonly tessdata: string | null;
  readonly only: NodeName | null;
  /** Capture every planned case again even when a completed step with the same inputs exists. */
  readonly recapture: boolean;
  /** Whether triage's clusters are diagnosed (--no-diagnosis turns it off). */
  readonly diagnosis: boolean;
  /** How many hypotheses each cluster gets (the profile's `diagnosis.hypotheses`); absent in a thread stored before it existed, which has 1. */
  readonly hypotheses?: number;
  readonly agents: AgentSettings;
  /** Diagnosis dispatches only job kinds with a certificate for their configuration (--unattended). */
  readonly unattended: boolean;
  /** The folder of the certificates: the profile's `certificates`, else `workflow/evals/certificates`. */
  readonly certificates: string;
  /** The active tuning configurations when the thread started; absent in a thread stored before tuning existed, which uses none. */
  readonly tuning?: DispatchedTuning;
  /**
   * Whether confirmed clusters are repaired (null with --no-repair), each attempt's deadline and the attempts a cluster may get.
   */
  readonly repair: RepairSettings | null;
  /** Whether passed repair attempts are widened and promoted (false with --no-widening or --no-repair). */
  readonly widening: boolean;
  /** Whether the thread works in fix changes (--fix-changes); absent in a thread stored before it existed, which works without. */
  readonly fixChanges?: boolean;
  /**
   * How the thread discovers when its scope shows no difference; null when it does not (--no-discovery, --only, --no-diagnosis,
   * or the registry's case file), and absent in a thread stored before discovery ran in threads, which does not either.
   */
  readonly discovery?: DiscoverySettings | null;
  /** The goal the thread works toward (--goal), as its file was when the thread started; absent in a thread stored before goals existed. */
  readonly goal?: GoalOptions | null;
};

export type GoalOptions = {
  readonly file: GoalFile;
  /**
   * The coverage goal to work on: the goal itself, or the one that must be met first; null when the goal names none or an earlier thread met it. A thread that has
   * one only covers: it runs the original app alone and fixes nothing.
   */
  readonly coverage?: CoverageGoal | null;
  /** The met coverage goal in whose cases no build was found like the original yet, which a step waits for. */
  readonly comparison?: CoverageGoal | null;
  /** The most steps a thread takes, the rounds of a step's developer and the reviews that may ask for changes. */
  readonly steps: number;
  readonly rounds: number;
  readonly reviewRounds: number;
  /** The model time after which no step starts, and after which a step is given up. */
  readonly budgetMinutes: number;
  readonly stepMinutes: number;
};

export const defaultGoalOptions = { steps: 3, rounds: 6, reviewRounds: 3, budgetMinutes: 240, stepMinutes: 240 } as const;

export type DiscoverySettings = {
  /** The fixture case file the discovery's scenarios start from: the thread's --case-file, else `parity/cases/characters.json`. */
  readonly caseFile: string;
  /** How many targets get a scenario job. */
  readonly targets: number;
};

export const defaultDiscoveryTargets = 3;

export const defaultHypotheses = 1;

/** How many hypotheses each cluster of a thread gets. */
export function hypothesesOf(options: RunOptions): number {
  return options.hypotheses ?? defaultHypotheses;
}

/** Whether a thread works in fix changes: priors in diagnosis, planned repair and a fix change with every promotion. */
export function usesFixChanges(options: RunOptions): boolean {
  return options.fixChanges === true;
}

export type RepairSettings = {
  readonly deadlineMinutes: number;
  /** How many attempts a cluster may get in a thread, the first included; absent in a thread stored before it existed, which has 1. */
  readonly maxAttempts?: number;
  /** How many tries an attempt makes per confirmed hypothesis; absent in a thread stored before it existed, which has 1. */
  readonly tries?: number;
  /**
   * How many rounds of review a repair try's change gets before its build, each answered by a revision when the reviewer
   * asks for one; absent in a thread stored before reviews existed, which has none.
   */
  readonly reviewRounds?: number;
};

/** The most review rounds a repair try gets. */
export const maximumReviewRounds = 3;
export const defaultReviewRounds = 3;

/** The tuning folder: the profile's `tuning`, else `workflow/evals/tuning`. */
export function tuningFolder(profile: Profile, repositoryRoot: string): string {
  return resolve(repositoryRoot, profile.tuning ?? join("workflow", "evals", "tuning"));
}

export const defaultRepairDeadlineMinutes = 60;
export const defaultRepairMaxAttempts = 2;
export const defaultRepairTries = 1;
/** The most tries one attempt makes, whatever its hypotheses and `repair.tries`. */
export const maximumTries = 6;

/** How many tries an attempt makes per confirmed hypothesis of its cluster. */
export function triesOf(settings: RepairSettings): number {
  return settings.tries ?? defaultRepairTries;
}

function cacheFolder(args: Arguments, profile: Profile, env: Environment): Pick<RunOptions, "canonicalCache" | "canonicalCacheSource"> {
  if (args.liveCanonical) return { canonicalCache: null, canonicalCacheSource: "off" };
  if (args.canonicalCache !== null) return { canonicalCache: args.canonicalCache, canonicalCacheSource: "option" };
  const fromEnvironment = env["PARITY_CANONICAL_CACHE"];
  if (fromEnvironment !== undefined && fromEnvironment.length > 0) {
    return { canonicalCache: fromEnvironment, canonicalCacheSource: "environment" };
  }
  if (profile.canonicalCache !== undefined) return { canonicalCache: profile.canonicalCache, canonicalCacheSource: "profile" };
  return { canonicalCache: join(localDataFolder(env), "canonical-cache"), canonicalCacheSource: "default" };
}

/** A goal whose measure nobody approved is only a proposal: no thread works toward it. */
function approved<Goal extends GoalFile>(goal: Goal): Goal {
  if (goal.approved === undefined) throw new SetupError(`The goal ${goal.name} is only proposed: a person has to approve its measure in its file.`);
  return goal;
}

/**
 * What a goal waits for: the coverage goal it names, then a build like the original in the cases of that goal. A thread
 * covers for the goal that waits, but no thread takes the steps of another goal: that one has to be met before.
 */
function due(goal: GoalFile, repositoryRoot: string): Pick<GoalOptions, "coverage" | "comparison"> {
  const own = { coverage: goal.step === "discover" ? goal : null, comparison: null };
  if (goal.after === undefined) return own;
  const named = approved(readGoalFile(repositoryRoot, goal.after, GoalFileSchema));
  if (named.step === "develop" || goal.step === "discover") {
    if (wasGoalMet(workflowPaths(repositoryRoot), named)) return own;
    throw new SetupError(`The goal ${goal.name} waits for the goal ${named.name}, which no thread met yet: work toward that one first.`);
  }
  const folder = coverageFolder(workflowPaths(repositoryRoot).workflowFolder);
  if (!wasMet(folder, named)) return { coverage: named, comparison: null };
  return { coverage: null, comparison: wasCompared(folder, named) ? null : named };
}

/** Both are about every case and the usual threshold; a part of them could never meet the goal, or would hide a difference. */
function requireWholeSuite(args: Arguments): void {
  const partial = partialSuite(args);
  if (partial.length > 0) {
    throw new SetupError(`--goal ${args.goal} waits for its coverage goal, which needs every case and discovery: leave out ${partial.join(", ")}.`);
  }
}

/** Fills in defaults from the profile and the environment and makes every path absolute. */
export function resolveRunOptions(args: Arguments, profile: Profile, env: Environment, repositoryRoot: string): RunOptions {
  const absolute = (path: string | null): string | null => (path === null ? null : resolve(repositoryRoot, path));
  const cache = cacheFolder(args, profile, env);
  const caseFile = args.caseFile === null ? fixtureCaseFile(repositoryRoot) : resolve(repositoryRoot, args.caseFile);
  const goal = args.goal === null ? null : approved(readGoalFile(repositoryRoot, args.goal, GoalFileSchema));
  const { coverage = null, comparison = null } = goal === null ? {} : due(goal, repositoryRoot);
  // A comparison alone finds no new cases.
  if (coverage !== null || comparison !== null) requireWholeSuite(coverage === null ? { ...args, noDiscovery: false } : args);
  const discovery = args.noDiscovery || args.noDiagnosis || args.only !== null || isRegistryCaseFile(caseFile, registryPaths(repositoryRoot)) ? null
    : { caseFile, targets: profile.discovery?.targets ?? coverage?.targetsPerThread ?? defaultDiscoveryTargets };
  return {
    caseFile,
    cases: args.cases,
    captures: args.captures,
    settingsOverlay: absolute(args.settingsOverlay ?? profile.settingsOverlay ?? null),
    threshold: args.threshold,
    canonicalCache: absolute(cache.canonicalCache),
    canonicalCacheSource: cache.canonicalCacheSource,
    noOcr: args.noOcr,
    tessdata: absolute(args.tessdata),
    only: args.only,
    recapture: args.recapture,
    diagnosis: !args.noDiagnosis,
    hypotheses: profile.diagnosis?.hypotheses ?? defaultHypotheses,
    agents: resolveAgentSettings(profile.agents, env),
    unattended: args.unattended,
    certificates: resolve(repositoryRoot, profile.certificates ?? join("workflow", "evals", "certificates")),
    // Only the job kinds the thread dispatches: a stale configuration of another kind does not stop it.
    tuning: readDispatchedTuning(tuningFolder(profile, repositoryRoot), dispatchedJobKinds({ diagnosis: !args.noDiagnosis, only: args.only, discovery })),
    repair: args.noRepair ? null : {
      deadlineMinutes: profile.repair?.deadlineMinutes ?? defaultRepairDeadlineMinutes,
      maxAttempts: profile.repair?.maxAttempts ?? defaultRepairMaxAttempts,
      tries: profile.repair?.tries ?? defaultRepairTries,
      reviewRounds: profile.repair?.reviewRounds ?? defaultReviewRounds,
    },
    widening: !args.noRepair && !args.noWidening,
    fixChanges: args.fixChanges,
    discovery,
    goal: goal === null ? null : {
      file: goal,
      coverage,
      comparison,
      steps: profile.goal?.steps ?? defaultGoalOptions.steps,
      rounds: profile.goal?.rounds ?? defaultGoalOptions.rounds,
      reviewRounds: profile.goal?.reviewRounds ?? defaultGoalOptions.reviewRounds,
      budgetMinutes: profile.goal?.budgetMinutes ?? defaultGoalOptions.budgetMinutes,
      stepMinutes: profile.goal?.stepMinutes ?? defaultGoalOptions.stepMinutes,
    },
  };
}

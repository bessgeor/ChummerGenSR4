import type { Pause, PauseGate } from "../loop/loop-control.js";
import { z } from "zod";
import { SetupError } from "../host/setup-error.js";
import { CoverageRecordSchema, OutOfReachSchema, type DiscoveryCoverage, type TargetCoverage } from "../loop/coverage-record.js";
import { goalName } from "../options/goal-name.js";
import type { RunOptions } from "../options/run-options.js";
import { readDocument } from "../steps/read-document.js";
import type { DispatchedTuning } from "../tuning/tuning.js";
import type { DiscoveryRunner } from "./discovery-runner.js";
import type { Concluded, DiscoveryOptions } from "./discovery-state.js";
import { isPromptProof } from "./targets.js";

/** What a workflow thread records of its discovery thread. */
export type ThreadDiscovery = {
  readonly threadId: string;
  readonly exitStatus: number;
  /** The cases the discovery admitted to the registry. */
  readonly admitted: readonly string[];
  /** The admitted cases whose scenario differs. */
  readonly differing: readonly string[];
  /** The discovery thread's `discovery.json`. */
  readonly documentPath: string;
  /** What the discovery adds to the thread's coverage; null when it read no coverage, absent in a thread stored before it was recorded. */
  readonly coverage?: DiscoveryCoverage | null;
};

/** What the thread's discovery adds to its exit status: its status (0, 1 or 2; a setup error is thrown, never concluded), or 0 without discovery. */
export function threadDiscoveryStatus(discovery: ThreadDiscovery | null): number {
  return discovery?.exitStatus ?? 0;
}

const named = (cases: readonly string[]): string => (cases.length === 0 ? "" : ` (${cases.join(", ")})`);

/** The report's `Discovery:` line; none when the thread did not discover. */
export function threadDiscoveryLines(discovery: ThreadDiscovery | null): string[] {
  if (discovery === null) return [];
  return [`Discovery: ${discovery.threadId} exit ${discovery.exitStatus}; ${discovery.admitted.length} admitted${named(discovery.admitted)}, `
    + `${discovery.differing.length} differing${named(discovery.differing)}; ${discovery.documentPath}`];
}

/** The ID of a workflow thread's discovery thread: one per workflow thread, so a resumed workflow thread finds it. */
export function discoveryThreadId(workflowThread: string): string {
  return `disc-${workflowThread}`;
}

/** The discovery thread's options: the workflow thread as the baseline, its fixture case file, targets and the options they share. */
export function threadDiscoveryOptions(workflowThread: string, options: RunOptions): DiscoveryOptions {
  const settings = options.discovery;
  if (settings == null) throw new Error(`Thread ${workflowThread} does not discover.`);
  const tuning: DispatchedTuning = Object.fromEntries((["rank", "scenario"] as const).flatMap((kind) => {
    const configuration = options.tuning?.[kind];
    return configuration === undefined ? [] : [[kind, configuration]];
  }));
  return {
    from: workflowThread, caseFile: settings.caseFile, settingsOverlay: options.settingsOverlay, threshold: options.threshold, canonicalCache: options.canonicalCache,
    canonicalCacheSource: options.canonicalCacheSource, targets: settings.targets, unattended: options.unattended, agents: options.agents, certificates: options.certificates,
    ...(options.tuning === undefined ? {} : { tuning }),
    // A thread that covers discovers for the coverage goal its own goal waits for.
    goal: options.goal?.coverage?.name ?? goalName(options),
  };
}

/** The fields of `discovery.json` a workflow thread records. */
const DiscoveryResultSchema = z.looseObject({
  registry: z.looseObject({ admitted: z.array(z.string()) }),
  targets: z.looseObject({ count: z.number().int().nonnegative() }),
  coverage: z.looseObject({
    before: z.looseObject({ controls: CoverageRecordSchema.shape.controls, interactions: CoverageRecordSchema.shape.interactions }).nullable(),
    after: z.looseObject({ controls: CoverageRecordSchema.shape.controls, interactions: CoverageRecordSchema.shape.interactions }).nullable(),
    outOfReach: OutOfReachSchema.nullable().optional(),
    coveredTargets: z.array(z.string()).nullable().optional(),
  }),
  attempts: z.looseObject({ feasibleUntried: z.array(z.string()), tried: z.array(z.string()), infeasible: z.array(z.string()) }).nullable().optional(),
  scenarios: z.array(z.looseObject({
    case: z.string().nullable(),
    admission: z.string().nullable(),
    visual: z.looseObject({ outcome: z.string() }).nullable(),
    proofs: z.looseObject({ interactions: z.array(z.string()) }).nullable().optional(),
  })),
});

/**
 * The targets the registry covers and the rank's others by attempt, each in one list (see `TargetCoverageSchema`); no
 * others when the discovery found no target, null when it had targets and no register step recorded their attempts.
 */
function targetCoverage(document: z.infer<typeof DiscoveryResultSchema>): TargetCoverage | null {
  const attempts = document.attempts ?? null;
  if (attempts === null && document.targets.count > 0) return null;
  const covered = document.coverage.coveredTargets ?? null;
  const uncovered = (targets: readonly string[]) => targets.filter((target) => covered === null || !covered.includes(target));
  return {
    feasibleUntried: uncovered(attempts?.feasibleUntried ?? []), tried: uncovered(attempts?.tried ?? []), infeasible: uncovered(attempts?.infeasible ?? []),
    covered: covered === null ? null : [...covered],
  };
}

/** What a concluded discovery thread found, read from its `discovery.json`; a document that cannot be read or an exit status other than 0, 1 or 2 is a setup error. */
export function readThreadDiscovery(threadId: string, concluded: Concluded): ThreadDiscovery {
  if (![0, 1, 2].includes(concluded.exitStatus)) throw new SetupError(`Discovery thread ${threadId} concluded with exit status ${concluded.exitStatus}; a conclusion has 0, 1 or 2.`);
  const document = readDocument(concluded.path, DiscoveryResultSchema);
  const differing = document.scenarios.flatMap((item) => (item.case !== null && item.admission === "admitted" && item.visual?.outcome === "finding" ? [item.case] : []));
  const { before, after } = document.coverage;
  // A prompt proof leaves the count of exercised bindings as it is, so the proved prompts are counted from the proofs.
  const prompts = new Set(document.scenarios.flatMap((item) => item.proofs?.interactions.filter(isPromptProof) ?? []));
  const coverage: DiscoveryCoverage | null = before === null || after === null ? null : {
    proved: { controls: after.controls.observed - before.controls.observed, interactions: after.interactions.exercised - before.interactions.exercised, prompts: prompts.size },
    outOfReach: document.coverage.outOfReach ?? null,
    targets: targetCoverage(document),
  };
  return { threadId, exitStatus: concluded.exitStatus, admitted: document.registry.admitted, differing, documentPath: concluded.path, coverage };
}

export type ThreadDiscoveryInput = {
  readonly threadId: string;
  readonly options: RunOptions;
  /** Whether the workflow thread's own cases differ, so that a scenario must prove something to be admitted. */
  readonly differencesLeft?: boolean;
};

/** The discovery of the graph's `discovery` stage. */
export interface ThreadDiscoverySteps {
  /**
   * Runs the workflow thread's discovery thread to its conclusion: it starts it, resumes it when it is unfinished, or reads the
   * conclusion of a finished one without running it again. A failure is thrown, and an unfinished discovery thread stays resumable.
   * Given the folder of the loop that runs the workflow thread, the discovery thread pauses with that loop.
   */
  discover(input: ThreadDiscoveryInput, signal?: AbortSignal, loopFolder?: string | null): Promise<ThreadDiscovery>;
}

/** A workflow thread's discovery through the discovery runner. */
export class RunnerDiscovery implements ThreadDiscoverySteps {
  constructor(
    private readonly runner: DiscoveryRunner,
    private readonly log: (line: string) => void,
    /** Records a pause of the discovery thread as one of the workflow thread whose `discovery` stage waits for it. */
    private readonly recordPause: (workflowThreadId: string, pause: Pause) => void,
  ) {}

  async discover(input: ThreadDiscoveryInput, signal?: AbortSignal, loopFolder: string | null = null): Promise<ThreadDiscovery> {
    const gate: PauseGate | null = loopFolder === null ? null : {
      folder: loopFolder, log: this.log, onPause: (pause) => this.recordPause(input.threadId, pause), reason: `the discovery of workflow thread ${input.threadId}`,
    };
    const id = discoveryThreadId(input.threadId);
    const found = await this.runner.thread(id);
    let concluded: Concluded;
    switch (found.kind) {
      case "absent": {
        const options: DiscoveryOptions = { ...threadDiscoveryOptions(input.threadId, input.options), ...(input.differencesLeft === true ? { provenOnly: true } : {}) };
        this.log(`Discovery thread ${id}: baseline ${options.from}, ${options.targets} targets at most.`);
        concluded = await this.runner.start(id, options, signal, gate);
        break;
      }
      case "unfinished":
        this.log(`Resuming discovery thread ${id}.`);
        concluded = await this.runner.resume(id, signal, gate);
        break;
      case "finished":
        this.log(`Discovery thread ${id} already finished; its conclusion is read without running it again.`);
        concluded = found.concluded;
        break;
    }
    // Each scenario's execution and visual outcomes and the registry before and after, as npm run discover reports them.
    for (const line of concluded.lines) this.log(line);
    this.log(`Discovery thread ${id} finished: exit ${concluded.exitStatus}; ${concluded.path}`);
    return readThreadDiscovery(id, concluded);
  }
}

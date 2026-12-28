import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { delay } from "../host/desktop-lane.js";
import { exclusivelyLocked, tryExclusiveLock } from "../host/exclusive-lock.js";
import type { PauseGate } from "../loop/loop-control.js";
import type { RankContext, ScenarioContext } from "./discovery-context.js";
import type { DiscoveryPaths } from "./discovery-paths.js";
import type { DiscoveryRunner } from "./discovery-runner.js";
import type { DiscoveryOptions, DiscoveryStateValue, JobState } from "./discovery-state.js";
import type { RankOutput, ScenarioOutput } from "./job-schemas.js";
import { validateRank, validateScenario } from "./validation.js";

/** The answers another thread wrote for a discovery thread before it started. */
export type WrittenAhead = {
  readonly thread: string;
  readonly rank: JobState<RankOutput>;
  /** The answered scenario jobs by target. */
  readonly scenarios: Readonly<Record<string, JobState<ScenarioOutput>>>;
  /** Model time of these jobs, which counts for the thread that takes them. */
  readonly agentMilliseconds: number;
  /** The keys of the targets the rank judged; absent for one written before verdicts were kept. */
  readonly rankKeys?: Readonly<Record<string, string>>;
};

/** The thread that writes ahead for a discovery thread: one each, so a resumed one is found by its ID. */
export function aheadThreadId(discoveryThread: string): string {
  return `${discoveryThread}-ahead`;
}

/** Held while a thread writes ahead; it ends with the process that holds it. */
const lockOf = (folders: DiscoveryPaths): string => join(folders.root, "ahead.lock");

/** A look at the lock holds it for a moment. */
const lookMilliseconds = 1_000;

const isAnswered = <T>(job: JobState<T>): boolean => job.status === "done" && job.answer !== null;

function answerOf<T>({ status, answer, records }: JobState<T>): JobState<T> {
  return { status, answer, records, waiting: null, failure: null };
}

/**
 * The rank without the verdicts its thread carried over: they are not its job's, and whether one still holds is for the thread
 * that takes the rank to find.
 */
function judgedBy(rank: JobState<RankOutput>, keys: Readonly<Record<string, string>>): JobState<RankOutput> {
  const answer = rank.answer!;
  return { ...rank, answer: { ...answer, output: { ...answer.output, rankings: answer.output.rankings.filter((ranking) => keys[ranking.targetId] !== undefined) } } };
}

/**
 * The answers written ahead for a discovery thread, or null. It waits while they are being written. Answers for another
 * source or other fixture cases are not taken.
 */
export async function takeAhead(
  discoveryThread: string, expected: { readonly sourceSha256: string; readonly caseFileSha256: string }, folders: DiscoveryPaths,
  readState: (threadId: string) => Promise<Partial<DiscoveryStateValue>>, log: (line: string) => void, signal?: AbortSignal, pollMilliseconds = 5_000,
): Promise<WrittenAhead | null> {
  // Each side makes its folder before it looks for the other's (see `writeAhead`), so nothing starts to write unseen.
  mkdirSync(folders.thread(discoveryThread).root, { recursive: true });
  const thread = aheadThreadId(discoveryThread);
  if (!existsSync(folders.thread(thread).root)) return null;
  for (let waited = false; exclusivelyLocked(lockOf(folders)); waited = true) {
    if (!waited) log(`Discovery thread ${discoveryThread} waits for the scenarios being written ahead for it.`);
    await delay(pollMilliseconds, signal);
  }
  const { prepared, rankJob, scenarios, agentMilliseconds } = await readState(thread);
  if (prepared == null || rankJob === undefined || !isAnswered(rankJob)) return null;
  if (prepared.sourceSha256 !== expected.sourceSha256 || prepared.caseFileSha256 !== expected.caseFileSha256) {
    log(`Discovery: what ${thread} wrote ahead is for other sources or cases and is not used.`);
    return null;
  }
  const answered = Object.values(scenarios ?? {}).filter(isAnswered);
  log(`Discovery: ${thread} wrote the rank and ${answered.length} scenarios ahead.`);
  const { rankKeys } = prepared;
  return {
    thread, rank: rankKeys === undefined ? answerOf(rankJob) : judgedBy(answerOf(rankJob), rankKeys), scenarios: Object.fromEntries(answered.map((job) => [job.targetId, answerOf(job)])),
    agentMilliseconds: agentMilliseconds ?? 0, ...(rankKeys === undefined ? {} : { rankKeys }),
  };
}

/** The rank written ahead without the targets covered since, or null when it does not rank every target of the context. */
export function aheadRank(ahead: WrittenAhead | null | undefined, context: RankContext): JobState<RankOutput> | null {
  const answer = ahead?.rank.answer;
  if (answer == null) return null;
  const known = new Set(context.targets.map((target) => target.id));
  const output = { ...answer.output, rankings: answer.output.rankings.filter((ranking) => known.has(ranking.targetId)) };
  return validateRank(output, context).length > 0 ? null : { ...ahead!.rank, answer: { ...answer, output } };
}

/** The scenario written ahead for the context's target, or null when there is none or it no longer fits the target. */
export function aheadScenario(ahead: WrittenAhead | null | undefined, context: Pick<ScenarioContext, "target" | "fixtures">): JobState<ScenarioOutput> | null {
  const job = ahead?.scenarios[context.target.id];
  return job?.answer == null || validateScenario(job.answer.output, context).length > 0 ? null : job;
}

/** Whether nothing was written ahead yet for a discovery thread that has not started. */
export function lacksAhead(discoveryThread: string, folders: DiscoveryPaths): boolean {
  return !existsSync(folders.thread(discoveryThread).root) && !existsSync(folders.thread(aheadThreadId(discoveryThread)).document);
}

/** Writes the rank and the scenarios for a discovery thread that has not started, or goes on with what was begun. Returns what came of it. */
export async function writeAhead(
  runner: DiscoveryRunner, folders: DiscoveryPaths, discoveryThread: string, options: DiscoveryOptions, signal?: AbortSignal, gate: PauseGate | null = null,
): Promise<string> {
  const release = tryExclusiveLock(lockOf(folders), lookMilliseconds);
  if (release === null) return "another process writes scenarios ahead";
  try {
    const thread = aheadThreadId(discoveryThread);
    mkdirSync(folders.thread(thread).root, { recursive: true });
    if (!lacksAhead(discoveryThread, folders)) return "its thread got there first";
    const found = await runner.thread(thread);
    if (found.kind !== "finished") await (found.kind === "absent" ? runner.start(thread, { ...options, ahead: true }, signal, gate) : runner.resume(thread, signal, gate));
    return `${thread} wrote its scenarios`;
  } finally {
    release();
  }
}

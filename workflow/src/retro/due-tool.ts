import { join } from "node:path";
import type { EvalRecord } from "../evals/eval-record.js";
import type { WorkflowPaths } from "../paths.js";
import { isBuiltFor, type Tool } from "../self/tool-history.js";
import { maySee, type FindingNow } from "./look-back.js";
import type { RetroDocument } from "./retro-schemas.js";
import { copyRun } from "./run-files.js";
import type { RunGoals } from "./run-goals.js";
import { taskKinds } from "./task-kinds.js";
import { jobsOfTask } from "./tasks.js";

/** How often the loop builds something for the same finding: once more when that did not help. */
export const triesPerFinding = 2;
/** How often within a day the machine, a job or git may end a try before the next one waits. */
export const blockedToolsPerDay = 3;
/** How many jobs of a finding's runs the work on it gets in full. */
const maximumEvidence = 12;

export type RetroNow = {
  readonly retro: RetroDocument;
  readonly findings: readonly FindingNow[];
};

export type OpenFinding = { readonly retro: RetroDocument; readonly finding: FindingNow };

/** A finding of kind tooling debt that the loop should build something for. */
export type DueTool = OpenFinding & {
  readonly goal: string;
  /** The other open findings about the work for the goal, some of which may be the same problem. */
  readonly others: readonly OpenFinding[];
};

/** The jobs of the runs or tasks that a finding names, by their names in the retro's table. */
function jobsShown(
  { runs, topic }: RetroDocument,
  finding: FindingNow,
  records: readonly EvalRecord[],
): { readonly name: string; readonly jobs: readonly EvalRecord[] }[] {
  const kind = taskKinds.find((task) => task === topic);
  return finding.runs.map(({ run }) => ({
    name: run,
    jobs:
      kind === undefined
        ? records.filter((record) => record.recordId === runs[run])
        : jobsOfTask(records, kind, runs[run] ?? ""),
  }));
}

/** The goal that most of a finding's jobs worked for; null when none names one. */
function goalOf(jobs: readonly EvalRecord[], goals: RunGoals): string | null {
  const counts = new Map<string, number>();
  for (const job of jobs) {
    const goal = goals(job);
    if (goal != null) counts.set(goal, (counts.get(goal) ?? 0) + 1);
  }
  return [...counts].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;
}

/** Whether a finding still needs something built. */
function isOpen({ retroId }: RetroDocument, { title, exit, now, tools }: FindingNow): boolean {
  if (exit !== "tooling-debt" || now === null || now.state === "reached") return false;
  const tries = tools.filter((tool) => tool.outcome !== "blocked");
  const last = tries.at(-1);
  if (last === undefined) return true;
  const isOwn = (tool: Tool) => isBuiltFor(tool, retroId, title);
  // One that was only joined to others so far still gets a tool of its own.
  if (tries.length >= triesPerFinding && tries.some(isOwn)) return false;
  // A merged tool has helped or not only once enough later work says so.
  if (last.outcome === "merged") return now.state === "not reached";
  return last.outcome === "not_merged" || (last.outcome === "gave_up" && !isOwn(last));
}

/** The goal that the work a finding is about was for; null for none. */
const goalServed = (
  retro: RetroDocument,
  finding: FindingNow,
  records: readonly EvalRecord[],
  goals: RunGoals,
): string | null =>
  goalOf(jobsShown(retro, finding, records).flatMap((shown) => shown.jobs), goals);

const lastOfEach = (retros: readonly RetroNow[]): RetroNow[] => [
  ...new Map(retros.map((item) => [item.retro.topic, item] as const)).values(),
];

/**
 * Why the loop never builds anything for a finding that asks for it, for each such finding of the
 * last retro of its kind, in words.
 */
export function leftToPerson(
  retros: readonly RetroNow[],
  records: readonly EvalRecord[],
  goals: RunGoals,
  openGoals: ReadonlySet<string>,
): ReadonlyMap<FindingNow, string> {
  const left = new Map<FindingNow, string>();
  for (const { retro, findings } of lastOfEach(retros)) {
    for (const finding of findings.filter((item) => isOpen(retro, item))) {
      const goal = goalServed(retro, finding, records, goals);
      if (goal === null) left.set(finding, "its runs worked for no goal");
      else if (!openGoals.has(goal))
        left.set(finding, `its runs worked for the goal ${goal}, which is not open`);
    }
  }
  return left;
}

/**
 * The finding whose tool the loop builds next, or null. Only the last retro of each kind counts,
 * as it names again what is still open, and only findings about the work of a goal that is still
 * worked on: the tool is a part of that goal. One tool is under way at a time.
 */
export function dueTool(
  retros: readonly RetroNow[],
  tools: readonly Tool[],
  records: readonly EvalRecord[],
  goals: RunGoals,
  openGoals: ReadonlySet<string>,
  now: Date,
): DueTool | null {
  if (tools.some((tool) => tool.outcome === "proposed" || tool.outcome === "waiting")) return null;
  const lately = tools.filter((tool) => now.getTime() - Date.parse(tool.startedUtc) < 86_400_000);
  if (lately.filter((tool) => tool.outcome === "blocked").length >= blockedToolsPerDay) return null;
  const open = lastOfEach(retros).flatMap(({ retro, findings }) =>
    findings
      .filter((finding) => isOpen(retro, finding))
      .map((finding) => ({ retro, finding, goal: goalServed(retro, finding, records, goals) })),
  );
  const first = open.find(({ goal }) => goal !== null && openGoals.has(goal));
  if (first === undefined) return null;
  const { retro, finding, goal } = first;
  const others = open
    .filter((item) => item !== first && item.goal === goal)
    .map((item) => ({ retro: item.retro, finding: item.finding }));
  return { retro, finding, goal: goal!, others };
}

/** Copies the jobs of the finding's runs, with their logs, into a folder for the work on it. */
export function copyEvidence(
  paths: WorkflowPaths,
  { retro, finding }: Pick<DueTool, "retro" | "finding">,
  records: readonly EvalRecord[],
  folder: string,
): void {
  jobsShown(retro, finding, records.filter(maySee))
    .flatMap(({ name, jobs }) => jobs.map((job) => ({ name, job })))
    .slice(0, maximumEvidence)
    .forEach(({ name, job }, index) =>
      copyRun(paths, job, join(folder, `${name}-${index + 1}-${job.jobKind}`)),
    );
}

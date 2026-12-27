import type { JobKind } from "../agents/agent-job.js";
import type { EvalRecord } from "../evals/eval-record.js";
import { jobCost } from "./job-cost.js";
import type { RunGoals } from "./run-goals.js";

/** The jobs of one name, such as a job kind or a goal, and what they cost together. */
export type CostGroup = {
  readonly name: string;
  readonly jobs: number;
  /** How many pieces the jobs make: the jobs themselves, or the blocks they belong to. */
  readonly pieces: number;
  readonly usd: number;
  /** The cost of the middle piece; null when no piece has a known cost. */
  readonly medianUsd: number | null;
  /** The jobs whose cost is not known, which the sums leave out. */
  readonly unknown: number;
};

export type CostReport = {
  readonly total: CostGroup;
  /** How much of the total was worked out from tokens, not reported by a provider. */
  readonly computedUsd: number;
  readonly byJob: readonly CostGroup[];
  readonly byBlock: readonly CostGroup[];
  readonly byGoal: readonly CostGroup[];
};

/** The block of work a job of the harness belongs to: what is planned, made and judged together. */
const blocks: Readonly<Record<JobKind, string>> = {
  hypothesis: "diagnosis",
  challenge: "diagnosis",
  grade: "grading",
  repair: "fix",
  review: "fix",
  rank: "discovery",
  scenario: "discovery",
  tune: "tuning proposal",
  "goal-plan": "goal step",
  "goal-challenge": "goal step",
  "goal-dev": "goal step",
  "goal-review": "goal step",
  "goal-audit": "goal step",
  "self-plan": "change of the harness",
  "self-dev": "change of the harness",
  "self-review": "change of the harness",
  retro: "retro",
};

/** The jobs of these blocks share a subject; a discovery's or a change's jobs share the thread. */
const bySubject = ["diagnosis", "fix", "goal step"];

type Piece = { readonly name: string; readonly id: string };

function blockOf(record: EvalRecord): Piece {
  if (record.origin === "eval-run") return { name: "eval run", id: record.threadId };
  const name = blocks[record.jobKind];
  const id = bySubject.includes(name) ? [record.threadId, record.subject.id] : [record.threadId];
  return { name, id: JSON.stringify(id) };
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Sums the jobs by name, the most expensive name first. */
function groupsOf(
  records: readonly EvalRecord[],
  pieceOf: (record: EvalRecord) => Piece,
): CostGroup[] {
  const names = new Map<string, Map<string, (number | null)[]>>();
  for (const record of records) {
    const { name, id } = pieceOf(record);
    const pieces = names.get(name) ?? new Map<string, (number | null)[]>();
    names.set(name, pieces.set(id, [...(pieces.get(id) ?? []), jobCost(record).usd]));
  }
  const sum = (costs: readonly number[]) => costs.reduce((total, cost) => total + cost, 0);
  const known = (costs: readonly (number | null)[]) => costs.filter((cost) => cost !== null);
  return [...names]
    .map(([name, pieces]) => {
      const costs = [...pieces.values()];
      const all = costs.flat();
      return {
        name,
        jobs: all.length,
        pieces: pieces.size,
        usd: sum(known(all)),
        medianUsd: median(costs.map(known).flatMap((of) => (of.length === 0 ? [] : [sum(of)]))),
        unknown: all.length - known(all).length,
      };
    })
    .sort((left, right) => right.usd - left.usd || left.name.localeCompare(right.name));
}

/** What the jobs cost at API prices, by job kind, by block and by goal. */
export function costReport(records: readonly EvalRecord[], goals: RunGoals): CostReport {
  const job = (name: string, record: EvalRecord): Piece => ({ name, id: record.recordId });
  const [total] = groupsOf(records, (record) => job("all", record));
  const computed = records.map(jobCost).filter((cost) => cost.source === "computed");
  const goalOf = (record: EvalRecord): string => {
    const goal = goals(record);
    if (goal === undefined) return "not recorded";
    return goal === null ? "no goal" : `goal ${goal}`;
  };
  return {
    total: total ?? { name: "all", jobs: 0, pieces: 0, usd: 0, medianUsd: null, unknown: 0 },
    computedUsd: computed.reduce((sum, cost) => sum + cost.usd!, 0),
    byJob: groupsOf(records, (record) =>
      job(record.origin === "eval-run" ? `${record.jobKind} in evals` : record.jobKind, record),
    ),
    byBlock: groupsOf(records, blockOf),
    byGoal: groupsOf(records, (record) => job(goalOf(record), record)),
  };
}

const usd = (value: number): string => `$${value.toFixed(2)}`;

/** The report as lines to print. */
export function costLines(report: CostReport): string[] {
  const { total, computedUsd } = report;
  const missing = (group: CostGroup) =>
    group.unknown === 0 ? "" : `; the cost of ${group.unknown} is not known`;
  const count = (number: number, of: string) => `${number} ${of}${number === 1 ? "" : "s"}`;
  const lines = (title: string, piece: string, groups: readonly CostGroup[]) => [
    title,
    ...groups.map((group) => {
      const middle = group.medianUsd === null ? "" : `, median ${usd(group.medianUsd)}`;
      const jobs = piece === "job" ? "" : ` with ${count(group.jobs, "job")}`;
      const made = `${count(group.pieces, piece)}${jobs}${middle}`;
      return `  ${group.name}: ${usd(group.usd)}, ${made}${missing(group)}`;
    }),
  ];
  return [
    `${count(total.jobs, "job")} cost ${usd(total.usd)} at API prices${missing(total)}.`,
    `Providers reported ${usd(total.usd - computedUsd)} of it; ` +
      `${usd(computedUsd)} is worked out from tokens.`,
    ...lines("By job:", "job", report.byJob),
    ...lines("By block:", "block", report.byBlock),
    ...lines("By goal:", "job", report.byGoal),
  ];
}

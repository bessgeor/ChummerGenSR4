import { SetupError } from "../host/setup-error.js";

export const metrics = ["prediction", "rootCause", "valid", "reached", "yield"] as const;
export type Metric = (typeof metrics)[number];

/**
 * The metrics each evaluated job kind scores: diagnosis answers by prediction and root cause, discovery answers by validity and
 * reach, and scenario answers also by yield.
 */
export const metricsOfJobKind = {
  hypothesis: ["prediction", "rootCause"], challenge: ["prediction", "rootCause"], rank: ["valid", "reached"], scenario: ["valid", "reached", "yield"],
} as const satisfies Record<string, readonly Metric[]>;

/** Fails unless the job kind scores the metric. */
export function requireMetric(jobKind: keyof typeof metricsOfJobKind, metric: Metric): void {
  const scored: readonly Metric[] = metricsOfJobKind[jobKind];
  if (!scored.includes(metric)) throw new SetupError(`A ${jobKind} run scores ${scored.slice(0, -1).join(", ")} and ${scored.at(-1)!}, not ${metric}.`);
}

/**
 * Fails when a tuning step measures `yield` on a run made without `--capture`: a candidate's changed plans have a yield only when
 * the run captures them.
 */
export function requireCapturedYield(metric: Metric, runs: readonly { readonly runId: string; readonly capture: unknown }[]): void {
  if (metric !== "yield") return;
  const uncaptured = runs.filter((run) => run.capture === null).map((run) => run.runId);
  if (uncaptured.length > 0) {
    throw new SetupError(`Tuning on yield needs runs made with --capture, and eval run ${uncaptured.join(", ")} was not: a changed plan has a yield only when the run captures it.`);
  }
}

/** The metric values a sample holds; `yield` is a count, the others pass or fail. */
export type MetricValues = {
  readonly prediction: boolean | null; readonly rootCause: boolean | null; readonly valid: boolean | null; readonly reached: boolean | null; readonly yield: number | null;
};

/** Whether a sample passes a metric, or null when it has no value of it: a yield passes when it is above 0. */
export function metricValue(sample: MetricValues, metric: Metric): boolean | null {
  if (metric !== "yield") return sample[metric];
  return sample.yield === null ? null : sample.yield > 0;
}

import type { AgentJob, AgentResult, AgentRunner, NotStarted } from "./agent-job.js";
import { wasNotStarted } from "./agent-job.js";

/** The failures of the API after which a job runs again on the subscription: a usage or rate limit, or an API that cannot be used. */
const fallbackKinds = new Set(["quota_exhausted", "infra"]);

/** The least time a fallback run is worth starting with. */
const minimumFallbackMinutes = 1;

/** The log file of a job's run on the fallback, beside the first run's. */
export function fallbackLogFile(logFile: string): string {
  return logFile.endsWith(".jsonl") ? `${logFile.slice(0, -".jsonl".length)}-fallback.jsonl` : `${logFile}-fallback`;
}

/**
 * Runs a job on the Claude API, and again on the Claude Code CLI under the subscription when the API failed with a
 * usage or rate limit or could not be used (no key, a refused key, no credit left, an unreachable API). An answer the model gave
 * badly, a refusal, a timeout, a request the API rejects as invalid and a writable job
 * that already changed files stay the API's result. The fallback gets what is left of the job's time limit. The result
 * says how long both runs took and what both used, without a cost.
 */
export class FallbackAgentRunner implements AgentRunner {
  constructor(
    private readonly primary: AgentRunner,
    private readonly fallback: AgentRunner,
    private readonly log: (line: string) => void = (line) => console.log(line),
  ) {}

  async run<T>(job: AgentJob<T>): Promise<AgentResult<T> | NotStarted> {
    const first = await this.primary.run(job);
    if (wasNotStarted(first) || first.ok || !fallbackKinds.has(first.failure.kind) || first.failure.noFallback === true) return first;
    if (job.signal?.aborted === true) return first;
    // The fallback gets what is left of the job's time limit, not a second one.
    const timeoutMinutes = job.choice.timeoutMinutes - first.durationMs / 60_000;
    if (timeoutMinutes < minimumFallbackMinutes) return first;
    this.log(`${job.label}: the Claude API failed (${first.failure.kind}: ${first.failure.message.slice(0, 300)}); running the job on the Claude Code CLI under the subscription instead.`);
    const second = await this.fallback.run({ ...job, choice: { ...job.choice, provider: "claude", timeoutMinutes }, logFile: fallbackLogFile(job.logFile) });
    if (wasNotStarted(second)) return first;
    const usage = second.usage === null ? first.usage : first.usage === null ? second.usage : {
      inputTokens: first.usage.inputTokens + second.usage.inputTokens,
      cachedInputTokens: first.usage.cachedInputTokens + second.usage.cachedInputTokens,
      outputTokens: first.usage.outputTokens + second.usage.outputTokens,
      // The API reports no cost, so the cost of both runs together is not known.
      costUsd: null,
    };
    return { ...second, usage, durationMs: first.durationMs + second.durationMs };
  }
}

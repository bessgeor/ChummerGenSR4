import type { AgentJob, AgentResult, AgentRunner, NotStarted } from "./agent-job.js";
import { wasNotStarted } from "./agent-job.js";

/** The failures of the API after which a job runs again on the subscription: a usage or rate limit, or an API that cannot be used. */
const fallbackKinds = new Set(["quota_exhausted", "infra"]);

/** The log file of a job's run on the fallback, beside the first run's. */
export function fallbackLogFile(logFile: string): string {
  return logFile.endsWith(".jsonl") ? `${logFile.slice(0, -".jsonl".length)}-fallback.jsonl` : `${logFile}-fallback`;
}

/**
 * Runs a job on the Claude API, and again on the Claude Code CLI under the subscription when the API failed with a
 * usage or rate limit or could not be used (no key, a refused key, an unreachable API). An answer the model gave
 * badly, a refusal and a timeout stay the API's result. A writable job's fallback starts from what the API run left
 * in its folder. The result says how long both runs took and what the API run used when the fallback ran too.
 */
export class FallbackAgentRunner implements AgentRunner {
  constructor(
    private readonly primary: AgentRunner,
    private readonly fallback: AgentRunner,
    private readonly log: (line: string) => void = (line) => console.log(line),
  ) {}

  async run<T>(job: AgentJob<T>): Promise<AgentResult<T> | NotStarted> {
    const first = await this.primary.run(job);
    if (wasNotStarted(first) || first.ok || !fallbackKinds.has(first.failure.kind)) return first;
    if (job.signal?.aborted === true) return first;
    this.log(`${job.label}: the Claude API failed (${first.failure.kind}); running the job on the Claude Code CLI under the subscription instead.`);
    const second = await this.fallback.run({ ...job, choice: { ...job.choice, provider: "claude" }, logFile: fallbackLogFile(job.logFile) });
    if (wasNotStarted(second)) return first;
    const usage = second.usage === null ? first.usage : first.usage === null ? second.usage : {
      inputTokens: first.usage.inputTokens + second.usage.inputTokens,
      cachedInputTokens: first.usage.cachedInputTokens + second.usage.cachedInputTokens,
      outputTokens: first.usage.outputTokens + second.usage.outputTokens,
      costUsd: second.usage.costUsd,
    };
    return { ...second, usage, durationMs: first.durationMs + second.durationMs };
  }
}

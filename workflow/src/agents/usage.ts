import type { AgentUsage } from "./agent-job.js";

/** What two runs of one job used together. A cost or cache count that either lacks is unknown. */
export function addedUsage(first: AgentUsage, second: AgentUsage): AgentUsage {
  const written =
    first.cacheWriteTokens === undefined || second.cacheWriteTokens === undefined
      ? {}
      : { cacheWriteTokens: first.cacheWriteTokens + second.cacheWriteTokens };
  return {
    inputTokens: first.inputTokens + second.inputTokens,
    cachedInputTokens: first.cachedInputTokens + second.cachedInputTokens,
    ...written,
    outputTokens: first.outputTokens + second.outputTokens,
    costUsd:
      first.costUsd === null || second.costUsd === null ? null : first.costUsd + second.costUsd,
  };
}

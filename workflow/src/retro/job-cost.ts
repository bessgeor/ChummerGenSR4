import { calcPrice } from "@pydantic/genai-prices";
import { claudeApiModel } from "../agents/claude-api-adapter.js";
import type { EvalRecord } from "../evals/eval-record.js";

/** The cost of a job at API prices, in USD; `usd` is null when it cannot be known. */
export type JobCost = {
  readonly usd: number | null;
  /** `reported` by the provider, or `computed` from the tokens and the price list. */
  readonly source: "reported" | "computed" | "unknown";
};

const unknown: JobCost = { usd: null, source: "unknown" };

/**
 * Prices go by the length of each request, but a record holds the tokens of a whole job. A job is
 * priced by this fraction of itself, so that its total is not taken for one very long request.
 */
const share = 1 / 10_000;

/** The model a job was priced as; null when its record does not name one. */
function pricedModel({ agent }: EvalRecord): { model: string; provider: string } | null {
  if (agent.provider === "codex")
    return agent.model === null ? null : { model: agent.model, provider: "openai" };
  if (agent.model === null && agent.provider === "claude") return null;
  return { model: claudeApiModel(agent.model), provider: "anthropic" };
}

/**
 * The cost of a job: what its provider reported, else its tokens at the price list's prices on
 * that day. The list is part of the package, so nothing is asked over the network.
 */
export function jobCost(record: EvalRecord): JobCost {
  const { usage } = record;
  if (usage === null) return unknown;
  if (usage.costUsd !== null) return { usd: usage.costUsd, source: "reported" };
  const priced = pricedModel(record);
  if (priced === null) return unknown;
  const price = calcPrice(
    {
      input_tokens: usage.inputTokens * share,
      cache_read_tokens: usage.cachedInputTokens * share,
      cache_write_tokens: (usage.cacheWriteTokens ?? 0) * share,
      output_tokens: usage.outputTokens * share,
    },
    priced.model,
    { providerId: priced.provider, timestamp: new Date(record.finishedUtc) },
  );
  return price ? { usd: price.total_price / share, source: "computed" } : unknown;
}

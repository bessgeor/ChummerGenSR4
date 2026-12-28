import { readFileSync } from "node:fs";
import { extname } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { SetupError } from "../host/setup-error.js";
import type { AgentFailure, AgentJob, AgentResult, AgentRunner, AgentUsage } from "./agent-job.js";
import { FileTools, fileTools } from "./claude-api-tools.js";
import { JobLog } from "./job-log.js";
import { addedUsage } from "./usage.js";
import { classifyFailure, failure, finishOutput, jsonSchemaOf, maxInvalidAnswers } from "./job-output.js";

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type StreamParams = Anthropic.Beta.Messages.MessageCreateParamsStreaming;

/** The part of the SDK client the adapter uses, so tests can stand in for it without calling the API. */
export type ClaudeApiClient = {
  stream(params: Omit<StreamParams, "stream">, options: { signal: AbortSignal }): { finalMessage(): Promise<BetaMessage> };
};

/** The variable that holds the API key the `claude-api` provider bills. */
export const claudeApiKeyVariable = "ANTHROPIC_API_KEY";

/** The model a job without one runs on. */
export const defaultClaudeApiModel = "claude-opus-5-6";

/** The CLI's model aliases, so a profile written for the CLI works on the API too. */
const modelAliases: Readonly<Record<string, string>> = {
  opus: "claude-opus-5-6", sonnet: "claude-sonnet-5-6", haiku: "claude-haiku-5-5", fable: "claude-fable-5-2",
};

/** Models that take the server-side refusal fallback, which re-runs a declined request on a model that can answer it. */
const fallbackModels = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-6", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

const answerTool = "submit_answer";
const maxTokens = 64_000;
const maxRequests = 200;
const maxNudges = 2;

export function claudeApiModel(model: string | null): string {
  if (model === null) return defaultClaudeApiModel;
  return modelAliases[model.toLowerCase()] ?? model;
}

/** The answer tool takes an object; an answer schema of another type is wrapped as its `answer` property. */
function answerSchema<T>(job: AgentJob<T>): { schema: Anthropic.Beta.Messages.BetaTool.InputSchema; wrapped: boolean } {
  const document = jsonSchemaOf(job.schema);
  if (document["type"] === "object") return { schema: document as Anthropic.Beta.Messages.BetaTool.InputSchema, wrapped: false };
  return { schema: { type: "object", properties: { answer: document }, required: ["answer"], additionalProperties: false }, wrapped: true };
}

const system = [
  "You work on one job in a folder on a Windows machine, with file tools only: Read, Glob and Grep, and in a writable job also Edit and Write.",
  "You cannot run commands. Paths are absolute or relative to the working folder.",
  `When you are done, call ${answerTool} exactly once with your answer; it must match the tool's schema. Your answer counts only through that tool.`,
].join(" ");

const imageTypes: Readonly<Record<string, "image/png" | "image/jpeg" | "image/gif" | "image/webp">> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
};

/** The first message: the evidence images first, then the prompt and where the job works. */
function firstMessage<T>(job: AgentJob<T>): BetaMessageParam {
  const images = job.images.map((image): Anthropic.Beta.Messages.BetaContentBlockParam => {
    const mediaType = imageTypes[extname(image).toLowerCase()];
    if (mediaType === undefined) throw new SetupError(`${job.label}: the evidence image ${image} is not a png, jpg, gif or webp file.`);
    return { type: "image", source: { type: "base64", media_type: mediaType, data: readFileSync(image).toString("base64") } };
  });
  const folders = [`Working folder: ${job.workspace.folder}${job.workspace.writable === true ? " (you may change files here)" : " (read only)"}`,
    ...job.workspace.readOnly.map((folder) => `Also readable: ${folder}`)].join("\n");
  const shown = job.images.length === 0 ? "" : `\n\nThe ${job.images.length} evidence images above are, in order: ${job.images.join(", ")}`;
  return { role: "user", content: [...images, { type: "text", text: `${folders}\n\n${job.prompt}${shown}` }] };
}

/** The tokens of all requests of a job. The API reports no cost, so the cost is null, not zero. */
function addUsage(total: AgentUsage | null, message: BetaMessage): AgentUsage {
  const usage = message.usage;
  const cached = usage.cache_read_input_tokens ?? 0;
  const written = usage.cache_creation_input_tokens ?? 0;
  const request = {
    inputTokens: usage.input_tokens + written + cached, cachedInputTokens: cached, cacheWriteTokens: written,
    outputTokens: usage.output_tokens, costUsd: null,
  };
  return total === null ? request : addedUsage(total, request);
}

/** How the API words an empty credit balance, which it reports with the status of an invalid request (400). */
const emptyBalance = /credit balance is too low/i;

/** How an error of the SDK fails the job: a rate or usage limit waits like a subscription's limit, a bad key is infrastructure. */
function failureOfError(label: string, error: unknown): AgentFailure {
  if (error instanceof Anthropic.RateLimitError) return failure("quota_exhausted", `${label}: the Claude API rate limit was hit: ${error.message}`);
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return failure("infra", `${label}: the Claude API refused the key (status ${error.status}); set ${claudeApiKeyVariable} to a valid key: ${error.message}`);
  }
  if (error instanceof Anthropic.APIError) {
    const status = typeof error.status === "number" ? error.status : null;
    const failed = failure(classifyFailure(error.message, status), `${label}: the Claude API failed (status ${status ?? "none"}): ${error.message}`);
    // A request the API rejects as invalid (an unknown model, a model the organization may not use, a bad image or schema)
    // fails the same way on every try: it is a configuration error to fix, not a reason to bill the subscription instead.
    // An account without credit, or at the spend limit its owner set, rejects every request with the same status, so there
    // the subscription does run the job.
    if (failed.kind === "quota_exhausted" || emptyBalance.test(error.message)) return failed;
    return status !== null && [400, 404, 413, 422].includes(status) ? { ...failed, noFallback: true } : failed;
  }
  return failure("infra", `${label}: the Claude API could not be reached: ${(error as Error).message}`);
}

/**
 * Runs a job on the Claude API (Messages API, with the SDK), billed to the API key in ANTHROPIC_API_KEY: the same
 * file tools as the CLI (edits only for a writable job), confined to the job's folders in this process, no other
 * tools, and the answer given through a tool whose schema is the job's.
 */
export class ClaudeApiAdapter implements AgentRunner {
  private client: ClaudeApiClient | null = null;

  constructor(
    private readonly environment: NodeJS.ProcessEnv,
    private readonly createClient: (environment: NodeJS.ProcessEnv) => ClaudeApiClient = defaultClient,
    private readonly clock: () => number = Date.now,
  ) {}

  async run<T>(job: AgentJob<T>): Promise<AgentResult<T>> {
    if (job.signal?.aborted === true) throw new SetupError(`${job.label}: not started because the run was stopped.`);
    const started = this.clock();
    let usage: AgentUsage | null = null;
    let sessionId: string | null = null;
    const finish = (result: { ok: true; output: T } | { ok: false; failure: AgentFailure }): AgentResult<T> =>
      ({ ...result, usage, durationMs: this.clock() - started, sessionId });

    // The subscription's CLI, which runs a job that fails like this, has them.
    if (job.web === true) return finish({ ok: false, failure: failure("infra", `${job.label}: jobs on the Claude API have no web tools.`) });
    if (this.client === null) {
      try {
        this.client = this.createClient(this.environment);
      } catch (error) {
        return finish({ ok: false, failure: failure("infra", `${job.label}: the Claude API client cannot be created: ${(error as Error).message}`) });
      }
    }
    const client = this.client;
    let tools: FileTools;
    let answer: ReturnType<typeof answerSchema>;
    try {
      tools = new FileTools(job);
      answer = answerSchema(job);
    } catch (error) {
      return finish({ ok: false, failure: failure("infra", `${job.label}: the job's tools cannot be prepared: ${(error as Error).message}`), });
    }
    const controller = new AbortController();
    let timedOut = false;
    let stopped = false;
    const log = new JobLog(job.logFile, job.label, () => controller.abort());
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, job.choice.timeoutMinutes * 60_000);
    const abort = () => {
      stopped = true;
      controller.abort();
    };
    job.signal?.addEventListener("abort", abort, { once: true });

    const model = claudeApiModel(job.choice.model);
    const fallback = fallbackModels.has(model);
    const params: Omit<StreamParams, "stream" | "messages"> = {
      model,
      max_tokens: maxTokens,
      system,
      thinking: { type: "adaptive" },
      output_config: { effort: job.choice.effort },
      cache_control: { type: "ephemeral" },
      tools: [...fileTools(job), { name: answerTool, description: "Gives your final answer to the job.", input_schema: answer.schema }],
      ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
    };
    const messages: BetaMessageParam[] = [];
    let outcome: { ok: true; output: T } | { ok: false; failure: AgentFailure };
    try {
      messages.push(firstMessage(job));
      log.write(`${JSON.stringify({ type: "request", model, effort: job.choice.effort, tools: params.tools?.map((tool) => ("name" in tool ? tool.name : "")) })}\n`);
      outcome = await this.loop(job, client, params, messages, tools, answer.wrapped, controller.signal, log, (message) => {
        usage = addUsage(usage, message);
        sessionId ??= message.id;
      });
    } catch (error) {
      if (stopped) {
        await this.close(log, timer, job, abort);
        throw new SetupError(`${job.label}: the Claude API job was stopped because the run was stopped.`);
      }
      if (timedOut) outcome = { ok: false, failure: failure("timeout", `${job.label}: the Claude API job ran longer than ${job.choice.timeoutMinutes} minutes and was stopped.`) };
      else if (error instanceof SetupError) {
        await this.close(log, timer, job, abort);
        throw error;
      } else outcome = { ok: false, failure: failureOfError(job.label, error) };
    }
    await this.close(log, timer, job, abort);
    // A run stopped after the last reply still ends as stopped, as the CLI adapter's does.
    if (stopped) throw new SetupError(`${job.label}: the Claude API job was stopped because the run was stopped.`);
    // A writable job that already changed files is not run again elsewhere, which would start from a half-made change.
    if (!outcome.ok && tools.changed) outcome = { ok: false, failure: { ...outcome.failure, noFallback: true } };
    return finish(outcome);
  }

  private async close<T>(log: JobLog, timer: NodeJS.Timeout, job: AgentJob<T>, abort: () => void): Promise<void> {
    clearTimeout(timer);
    job.signal?.removeEventListener("abort", abort);
    await log.close();
  }

  private async loop<T>(
    job: AgentJob<T>, client: ClaudeApiClient, params: Omit<StreamParams, "stream" | "messages">, messages: BetaMessageParam[],
    tools: FileTools, wrapped: boolean, signal: AbortSignal, log: JobLog, onMessage: (message: BetaMessage) => void,
  ): Promise<{ ok: true; output: T } | { ok: false; failure: AgentFailure }> {
    let invalidAnswers = 0;
    let nudges = 0;
    let lastInvalid: AgentFailure | null = null;
    for (let request = 0; request < maxRequests; request++) {
      const message = await client.stream({ ...params, messages }, { signal }).finalMessage();
      onMessage(message);
      log.write(`${JSON.stringify(message)}\n`);

      if (message.stop_reason === "refusal") {
        const details = message.stop_details?.category ?? "no category";
        return { ok: false, failure: failure("refused", `${job.label}: the model refused (${details}): ${message.stop_details?.explanation ?? ""}`.trim()) };
      }
      // Thinking blocks go back unchanged, so the history stays as the model wrote it.
      messages.push({ role: "assistant", content: message.content });
      if (message.stop_reason === "pause_turn") continue;
      const calls = message.content.filter((block): block is Anthropic.Beta.Messages.BetaToolUseBlock => block.type === "tool_use");
      if ((message.stop_reason as string) === "model_context_window_exceeded") {
        return { ok: false, failure: failure("invalid_output", `${job.label}: the conversation outgrew the model's context window.`) };
      }
      if (message.stop_reason === "max_tokens") {
        return { ok: false, failure: failure("invalid_output", `${job.label}: the model's reply ran past ${maxTokens} output tokens.`) };
      }
      if (calls.length === 0) {
        if (nudges++ >= maxNudges) return { ok: false, failure: lastInvalid ?? failure("invalid_output", `${job.label}: the model ended without calling ${answerTool}.`) };
        messages.push({ role: "user", content: `Call ${answerTool} with your answer now; an answer in text does not count.` });
        continue;
      }

      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      let accepted: T | null = null;
      for (const call of calls) {
        if (call.name !== answerTool) {
          const result = tools.run(call.name, call.input);
          results.push({ type: "tool_result", tool_use_id: call.id, content: result.content, ...(result.isError ? { is_error: true } : {}) });
          continue;
        }
        const given = wrapped ? (call.input as { answer?: unknown }).answer : call.input;
        const finished = finishOutput(job, given);
        if (finished.ok && accepted === null) {
          accepted = finished.output;
          results.push({ type: "tool_result", tool_use_id: call.id, content: "Answer accepted." });
        } else if (finished.ok) {
          results.push({ type: "tool_result", tool_use_id: call.id, content: "An answer was already accepted.", is_error: true });
        } else {
          lastInvalid = failure("invalid_output", `${job.label}: ${finished.failure.message}`);
          results.push({ type: "tool_result", tool_use_id: call.id, content: `${finished.failure.message}\nFix the answer and call ${answerTool} again.`, is_error: true });
        }
      }
      log.write(`${JSON.stringify({ type: "tool_results", results: results.map((result) => ({ id: result.tool_use_id, is_error: result.is_error === true, content: typeof result.content === "string" ? result.content.slice(0, 2000) : "[blocks]" })) })}\n`);
      if (accepted !== null) return { ok: true, output: accepted };
      if (calls.some((call) => call.name === answerTool) && ++invalidAnswers >= maxInvalidAnswers) {
        return { ok: false, failure: lastInvalid ?? failure("invalid_output", `${job.label}: the model gave no valid answer.`) };
      }
      messages.push({ role: "user", content: results });
    }
    return { ok: false, failure: failure("invalid_output", `${job.label}: the model made ${maxRequests} requests without a valid answer.`) };
  }
}

/** The SDK client, with the key in ANTHROPIC_API_KEY; without one the SDK's own sign-in (`ant auth login`) is used. */
function defaultClient(environment: NodeJS.ProcessEnv): ClaudeApiClient {
  const apiKey = environment[claudeApiKeyVariable];
  const anthropic = new Anthropic(apiKey === undefined || apiKey.length === 0 ? {} : { apiKey });
  return { stream: (params, options) => anthropic.beta.messages.stream(params, options) };
}

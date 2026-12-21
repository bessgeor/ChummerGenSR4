import { deepStrictEqual, equal, ok, rejects, throws } from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentJob, AgentResult } from "../src/agents/agent-job.js";
import { ClaudeApiAdapter, claudeApiModel, type ClaudeApiClient } from "../src/agents/claude-api-adapter.js";
import { FileTools } from "../src/agents/claude-api-tools.js";
import { claudeBackendOf, resolveAgentSettings } from "../src/agents/agent-settings.js";
import { SetupError } from "../src/host/setup-error.js";

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;

const schema = z.strictObject({ answer: z.number() });
type Answer = z.infer<typeof schema>;

function job(overrides: Partial<AgentJob<Answer>> = {}): AgentJob<Answer> {
  const folder = mkdtempSync(join(tmpdir(), "workflow-claude-api-"));
  return {
    kind: "hypothesis", label: "hypothesis d-1", prompt: "What is the answer?", images: [], schema,
    validate: (output) => (output.answer < 0 ? ["negative"] : []),
    workspace: { folder, readOnly: [] },
    choice: { provider: "claude-api", model: null, effort: "high", timeoutMinutes: 1 },
    logFile: join(folder, "logs", "claude-api.jsonl"),
    ...overrides,
  };
}

let ids = 0;
function message(content: unknown[], stopReason: string = "tool_use"): BetaMessage {
  return {
    id: `msg_${++ids}`, type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason: stopReason, stop_details: null,
    usage: { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 50 },
  } as unknown as BetaMessage;
}
const call = (name: string, input: unknown, id = `tu_${++ids}`) => ({ type: "tool_use", id, name, input });

/** A client that answers with the given messages in turn and records each request; it never calls the API. */
function fakeClient(replies: (BetaMessage | Error)[]) {
  const requests: { params: Record<string, unknown>; messages: unknown[] }[] = [];
  const client: ClaudeApiClient = {
    stream(params) {
      requests.push({ params: params as unknown as Record<string, unknown>, messages: structuredClone(params.messages) as unknown[] });
      const reply = replies.shift();
      return { finalMessage: async () => { if (reply === undefined) throw new Error("no more replies"); if (reply instanceof Error) throw reply; return reply; } };
    },
  };
  return { client, requests };
}

async function runWith(replies: (BetaMessage | Error)[], given = job()) {
  const fake = fakeClient(replies);
  let now = 0;
  const adapter = new ClaudeApiAdapter({}, () => fake.client, () => (now += 1000));
  return { result: await adapter.run(given), requests: fake.requests, job: given };
}

function failureOf(result: AgentResult<Answer>) {
  ok(!result.ok);
  return result.failure;
}

test("a job that answers through the answer tool succeeds, with the tokens of every request", async () => {
  const { result, requests, job: given } = await runWith([message([call("submit_answer", { answer: 42 })])]);
  ok(result.ok);
  deepStrictEqual(result.output, { answer: 42 });
  deepStrictEqual(result.usage, { inputTokens: 1110, cachedInputTokens: 1000, outputTokens: 50, costUsd: null });
  equal(result.sessionId?.startsWith("msg_"), true);
  const params = requests[0]!.params;
  equal(params["model"], "claude-opus-5-5");
  deepStrictEqual(params["thinking"], { type: "adaptive" });
  deepStrictEqual(params["output_config"], { effort: "high" });
  deepStrictEqual((params["tools"] as { name: string }[]).map((tool) => tool.name), ["Read", "Glob", "Grep", "submit_answer"]);
  deepStrictEqual(params["fallbacks"], "default");
  ok(readFileSync(given.logFile, "utf8").includes("submit_answer"));
});

test("a writable job also gets Edit and Write, and a model alias of the CLI names the API model", async () => {
  const given = job({ workspace: { folder: mkdtempSync(join(tmpdir(), "workflow-claude-api-")), readOnly: [], writable: true }, choice: { provider: "claude-api", model: "sonnet", effort: "low", timeoutMinutes: 1 } });
  const { requests } = await runWith([message([call("submit_answer", { answer: 1 })])], given);
  deepStrictEqual((requests[0]!.params["tools"] as { name: string }[]).map((tool) => tool.name), ["Read", "Glob", "Grep", "Edit", "Write", "submit_answer"]);
  equal(requests[0]!.params["model"], "claude-sonnet-5-5");
  equal(claudeApiModel("claude-haiku-4-5"), "claude-haiku-4-5");
});

test("a model without the refusal fallback is sent without it", async () => {
  const { requests } = await runWith([message([call("submit_answer", { answer: 1 })])], job({ choice: { provider: "claude-api", model: "claude-haiku-5-5", effort: "low", timeoutMinutes: 1 } }));
  equal(requests[0]!.params["fallbacks"], undefined);
  equal(requests[0]!.params["betas"], undefined);
});

test("file tools run in the job folder and their results go back before the answer", async () => {
  const given = job();
  writeFileSync(join(given.workspace.folder, "notes.txt"), "first\nthe answer is 7\n");
  const read = call("Read", { file_path: "notes.txt" });
  const { result, requests } = await runWith([message([read]), message([call("submit_answer", { answer: 7 })])], given);
  ok(result.ok);
  const second = requests[1]!.messages as { role: string; content: unknown }[];
  const results = second[2]!.content as { tool_use_id: string; content: string; is_error?: boolean }[];
  equal(results[0]!.tool_use_id, read.id);
  ok(results[0]!.content.includes("the answer is 7"));
  equal(results[0]!.is_error, undefined);
});

test("an invalid answer is sent back as a tool error and a corrected one is taken", async () => {
  const { result, requests } = await runWith([message([call("submit_answer", { answer: -1 })]), message([call("submit_answer", { answer: 3 })])]);
  ok(result.ok);
  deepStrictEqual(result.output, { answer: 3 });
  const results = (requests[1]!.messages as { content: unknown }[])[2]!.content as { content: string; is_error?: boolean }[];
  equal(results[0]!.is_error, true);
  ok(results[0]!.content.includes("negative"));
});

test("three invalid answers fail the job as invalid output", async () => {
  const bad = () => message([call("submit_answer", { answer: "x" })]);
  const failure = failureOf((await runWith([bad(), bad(), bad()])).result);
  equal(failure.kind, "invalid_output");
});

test("a model that ends without the answer tool is reminded, then fails as invalid output", async () => {
  const text = () => message([{ type: "text", text: "42" }], "end_turn");
  const { result, requests } = await runWith([text(), text(), text()]);
  equal(failureOf(result).kind, "invalid_output");
  equal(requests.length, 3);
});

test("a refusal fails the job as refused", async () => {
  const refusal = { ...message([], "refusal"), stop_details: { type: "refusal", category: "cyber", explanation: "no" } } as unknown as BetaMessage;
  equal(failureOf((await runWith([refusal])).result).kind, "refused");
});

test("API errors are classified: a rate limit waits, a bad key and other failures are infrastructure", async () => {
  const headers = new Headers();
  const rate = new Anthropic.RateLimitError(429, { type: "error", error: { type: "rate_limit_error", message: "slow down" } }, "slow down", headers);
  equal(failureOf((await runWith([rate])).result).kind, "quota_exhausted");
  const key = new Anthropic.AuthenticationError(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, "invalid x-api-key", headers);
  const failure = failureOf((await runWith([key])).result);
  equal(failure.kind, "infra");
  ok(failure.message.includes("ANTHROPIC_API_KEY"));
  equal(failureOf((await runWith([new Error("socket hang up")])).result).kind, "infra");
});

test("a stopped run throws a setup error", async () => {
  const controller = new AbortController();
  controller.abort();
  const adapter = new ClaudeApiAdapter({}, () => fakeClient([]).client);
  await rejects(adapter.run(job({ signal: controller.signal })), SetupError);
});

test("evidence images are sent in the first message", async () => {
  const given = job();
  const image = join(given.workspace.folder, "crop.png");
  writeFileSync(image, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const { requests } = await runWith([message([call("submit_answer", { answer: 1 })])], { ...given, images: [image] });
  const first = (requests[0]!.messages as { content: { type: string }[] }[])[0]!.content;
  deepStrictEqual(first.map((block) => block.type), ["image", "text"]);
});

test("file tools stay inside the job's folders and change files only in a writable job's folder", () => {
  const folder = mkdtempSync(join(tmpdir(), "workflow-claude-api-"));
  const source = mkdtempSync(join(tmpdir(), "workflow-claude-api-source-"));
  mkdirSync(join(source, "sub"));
  writeFileSync(join(source, "sub", "Form.cs"), "class Form { void Load() {} }\n");
  const readOnly = new FileTools({ workspace: { folder, readOnly: [source] } });
  equal(readOnly.run("Read", { file_path: join(source, "sub", "Form.cs") }).isError, false);
  equal(readOnly.run("Read", { file_path: join(folder, "..", "elsewhere.txt") }).isError, true);
  ok(String(readOnly.run("Grep", { pattern: "Load", path: source, glob: "*.cs" }).content).includes("Form.cs"));
  ok(String(readOnly.run("Glob", { pattern: "**/*.cs", path: source }).content).includes("Form.cs"));
  equal(readOnly.run("Write", { file_path: "a.txt", content: "x" }).isError, true);

  const writable = new FileTools({ workspace: { folder, readOnly: [source], writable: true } });
  equal(writable.run("Write", { file_path: "a.txt", content: "one two" }).isError, false);
  equal(writable.run("Edit", { file_path: "a.txt", old_string: "two", new_string: "three" }).isError, false);
  equal(readFileSync(join(folder, "a.txt"), "utf8"), "one three");
  equal(writable.run("Write", { file_path: join(source, "sub", "Form.cs"), content: "x" }).isError, true);
  equal(writable.run("Bash", { command: "ls" }).isError, true);
});

test("the Claude backend comes from PARITY_CLAUDE_BACKEND, else the profile, else the CLI", () => {
  equal(claudeBackendOf(undefined, {}), "cli");
  equal(claudeBackendOf({ claudeBackend: "api" }, {}), "api");
  equal(claudeBackendOf({ claudeBackend: "api" }, { PARITY_CLAUDE_BACKEND: "cli" }), "cli");
  equal(claudeBackendOf(undefined, { PARITY_CLAUDE_BACKEND: "API" }), "api");
  throws(() => claudeBackendOf(undefined, { PARITY_CLAUDE_BACKEND: "both" }), SetupError);

  const cli = resolveAgentSettings(undefined);
  equal(cli.jobs.hypothesis.provider, "claude");
  const api = resolveAgentSettings({ jobs: { grade: { provider: "claude", model: "opus" } } }, { PARITY_CLAUDE_BACKEND: "api" });
  equal(api.jobs.hypothesis.provider, "claude-api");
  equal(api.jobs.grade.provider, "claude-api");
  equal(api.jobs.grade.model, "opus");
  equal(api.jobs.challenge.provider, "codex");
  const one = resolveAgentSettings({ jobs: { repair: { provider: "claude-api" } } });
  equal(one.jobs.repair.provider, "claude-api");
  equal(one.jobs.hypothesis.provider, "claude");
});

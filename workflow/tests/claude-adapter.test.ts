import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { z } from "zod";
import type { AgentJob, AgentResult } from "../src/agents/agent-job.js";
import { answerLogFile, ClaudeAdapter, claudeArguments } from "../src/agents/claude-adapter.js";
import { SetupError } from "../src/host/setup-error.js";
import { fakeSpawn, stopFake, type Script } from "./fake-process.js";

const schema = z.strictObject({ answer: z.number() });
type Answer = z.infer<typeof schema>;

function job(overrides: Partial<AgentJob<Answer>> = {}): AgentJob<Answer> {
  const folder = mkdtempSync(join(tmpdir(), "workflow-claude-"));
  return {
    kind: "hypothesis", label: "hypothesis d-1", prompt: "What is the answer?", images: [], schema,
    validate: (output) => (output.answer < 0 ? ["negative"] : []),
    workspace: { folder, readOnly: ["C:/snapshot/source"] },
    choice: { provider: "claude", model: "sonnet", effort: "high", timeoutMinutes: 1 },
    logFile: join(folder, "logs", "claude.jsonl"),
    ...overrides,
  };
}

const init = (apiKeySource = "none") => JSON.stringify({ type: "system", subtype: "init", session_id: "s-1", apiKeySource });
const result = (fields: Record<string, unknown>) => JSON.stringify({
  type: "result", subtype: "success", is_error: false, total_cost_usd: 0.02,
  usage: { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 50 }, ...fields,
});

async function runWith(scripts: Script[], environment: NodeJS.ProcessEnv = {}, given = job()) {
  const fake = fakeSpawn(scripts);
  let now = 0;
  const adapter = new ClaudeAdapter("C:/tools/claude.exe", environment, fake.spawn, stopFake, () => (now += 1000));
  return { result: await adapter.run(given), calls: fake.calls, job: given };
}

function failureOf(result: AgentResult<Answer>) {
  if (result.ok) throw new Error("expected a failure");
  return result.failure;
}

test("the CLI runs headless with the schema, read-only tools, no MCP, settings or session, in the job folder", async () => {
  const { result: outcome, calls, job: given } = await runWith([{ lines: [init(), result({ structured_output: { answer: 42 } })], code: 0 }],
    { PATH: "p", ANTHROPIC_API_KEY: "secret", anthropic_auth_token: "t", CLAUDE_CODE_USE_BEDROCK: "1" });
  deepStrictEqual(outcome, {
    ok: true, output: { answer: 42 }, sessionId: "s-1", durationMs: 1000,
    usage: { inputTokens: 1110, cachedInputTokens: 1000, cacheWriteTokens: 100, outputTokens: 50, costUsd: 0.02 },
  });
  const call = calls[0]!;
  equal(call.command, "C:/tools/claude.exe");
  equal(call.cwd, given.workspace.folder);
  equal(call.input, "What is the answer?");
  deepStrictEqual(call.args, claudeArguments(given));
  deepStrictEqual(call.args.slice(0, 4), ["-p", "--output-format", "stream-json", "--verbose"]);
  const schemaText = call.args[call.args.indexOf("--json-schema") + 1]!;
  deepStrictEqual(JSON.parse(schemaText)["required"], ["answer"]);
  for (const [flag, value] of [["--effort", "high"], ["--model", "sonnet"], ["--permission-mode", "dontAsk"], ["--tools", "Read,Grep,Glob"], ["--add-dir", "C:/snapshot/source"], ["--setting-sources", ""]]) {
    equal(call.args[call.args.indexOf(flag!) + 1], value, flag);
  }
  // A bare tool name in --allowedTools would allow reads of every path, so none is given.
  ok(!call.args.includes("--allowedTools"));
  ok(call.args.includes("--strict-mcp-config") && call.args.includes("--no-session-persistence"));
  deepStrictEqual(call.env, { PATH: "p", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" });
  ok(readFileSync(given.logFile, "utf8").includes("\"structured_output\""));
});

test("the CLI's default model is used when the choice names none", async () => {
  const given = job({ choice: { provider: "claude", model: null, effort: "low", timeoutMinutes: 1 } });
  ok(!claudeArguments(given).includes("--model"));
});

test("an API-key source other than none stops the job as infra before its answer is used", async () => {
  const { result: outcome } = await runWith([{ lines: [init("ANTHROPIC_API_KEY"), result({ structured_output: { answer: 1 } })], code: 0, hang: true }]);
  const failure = failureOf(outcome);
  equal(failure.kind, "infra");
  ok(/would bill an API key/.test(failure.message));
});

test("error results are classified: usage limit, refusal, structured-output retries and other errors", async () => {
  const limit = await runWith([{ lines: [init(), result({ is_error: true, subtype: "error_during_execution", result: "Claude AI usage limit reached|1790886000" })], code: 1 }]);
  equal(failureOf(limit.result).kind, "quota_exhausted");
  const refusal = await runWith([{ lines: [init(), result({ stop_reason: "refusal", result: "I can't help with that." })], code: 0 }]);
  equal(failureOf(refusal.result).kind, "refused");
  const retries = await runWith([{ lines: [init(), result({ is_error: true, subtype: "error_max_structured_output_retries" })], code: 1 }]);
  equal(failureOf(retries.result).kind, "invalid_output");
  const other = await runWith([{ lines: [init(), result({ is_error: true, subtype: "error_during_execution", result: "Overloaded" })], code: 1 }]);
  equal(failureOf(other.result).kind, "infra");
  ok(other.result.usage !== null);
});

test("a missing or invalid structured output is invalid_output", async () => {
  const missing = await runWith([{ lines: [init(), result({ result: "The answer is 42." })], code: 0 }]);
  equal(failureOf(missing.result).kind, "invalid_output");
  const wrong = await runWith([{ lines: [init(), result({ structured_output: { answer: "42" } })], code: 0 }]);
  equal(failureOf(wrong.result).kind, "invalid_output");
  const rejected = await runWith([{ lines: [init(), result({ structured_output: { answer: -1 } })], code: 0 }]);
  ok(/negative/.test(failureOf(rejected.result).message));
});

const patient = (overrides: Partial<AgentJob<Answer>> = {}) => job({ choice: { provider: "claude", model: "sonnet", effort: "high", timeoutMinutes: 10 }, ...overrides });
const answers = (...given: unknown[]): Script[] => given.map((answer) => ({ lines: [init(), result({ structured_output: { answer } })], code: 0 }));

test("a refused answer is asked for again with what was wrong, and the runs count together", async () => {
  const { result: outcome, calls, job: given } = await runWith(answers(-1, "42", 42), {}, patient());
  deepStrictEqual(outcome, {
    ok: true, output: { answer: 42 }, sessionId: "s-1", durationMs: 3000,
    usage: { inputTokens: 3330, cachedInputTokens: 3000, cacheWriteTokens: 300, outputTokens: 150, costUsd: 0.06 },
  });
  equal(calls.length, 3);
  equal(calls[0]!.input, "What is the answer?");
  ok(calls[1]!.input.startsWith("What is the answer?") && calls[1]!.input.includes('{"answer":-1}') && /negative/.test(calls[1]!.input));
  ok(calls[2]!.input.includes('{"answer":"42"}') && !/negative/.test(calls[2]!.input));
  for (const file of [given.logFile, answerLogFile(given.logFile, 2), answerLogFile(given.logFile, 3)]) ok(existsSync(file), file);
});

test("a job ends with its third refused answer, and one without time or with changed files with its first", async () => {
  const third = await runWith(answers(-1, -2, -3, 42), {}, patient());
  equal(failureOf(third.result).kind, "invalid_output");
  equal(third.calls.length, 3);
  const late = await runWith(answers(-1, 42));
  equal(failureOf(late.result).kind, "invalid_output");
  equal(late.calls.length, 1);
  const folder = mkdtempSync(join(tmpdir(), "workflow-claude-"));
  const writable = await runWith(answers(-1, 42), {}, patient({ workspace: { folder, readOnly: [], writable: true } }));
  equal(failureOf(writable.result).kind, "invalid_output");
  equal(writable.calls.length, 1);
});

test("another answer that ends in a usage limit ends the job with that limit", async () => {
  const { result: outcome } = await runWith([...answers(-1), { lines: [], stderr: "You've hit your usage limit", code: 1 }], {}, patient());
  equal(failureOf(outcome).kind, "quota_exhausted");
  equal(outcome.usage, null);
});

test("a further answer that never comes leaves the job with its refused answer", async () => {
  const crash: Script = { lines: [init()], stderr: "Segmentation fault", code: 3 };
  const { result: outcome, calls } = await runWith([...answers(-1), crash, ...answers(42)], {}, patient());
  const failure = failureOf(outcome);
  equal(failure.kind, "invalid_output");
  ok(/negative/.test(failure.message));
  equal(outcome.durationMs, 2000);
  equal(calls.length, 2);
});

test("a CLI that crashes, cannot start or prints a usage limit without a result is classified from its output", async () => {
  const crash = await runWith([{ lines: [init(), "not json"], stderr: "Segmentation fault", code: 3 }]);
  const failure = failureOf(crash.result);
  equal(failure.kind, "infra");
  ok(/exited with 3 without a result/.test(failure.message) && /Segmentation fault/.test(failure.message));
  const missing = await runWith([{ lines: [], code: null, fail: "spawn C:/tools/claude.exe ENOENT" }]);
  ok(/ENOENT/.test(failureOf(missing.result).message));
  const limit = await runWith([{ lines: [], stderr: "You've hit your usage limit", code: 1 }]);
  equal(failureOf(limit.result).kind, "quota_exhausted");
});

test("a writable job may edit and write in accept-edits mode, still without a command tool or allowance rule", () => {
  const given = job({ workspace: { folder: "C:/attempt/source", readOnly: ["C:/attempt/context"], writable: true } });
  const args = claudeArguments(given);
  equal(args[args.indexOf("--permission-mode") + 1], "acceptEdits");
  equal(args[args.indexOf("--tools") + 1], "Read,Grep,Glob,Edit,Write");
  equal(args[args.indexOf("--add-dir") + 1], "C:/attempt/context");
  ok(!args.includes("--allowedTools") && !args.join(",").includes("Bash"));
});

test("only a job that may use the web gets its two tools, which need a leave by name", () => {
  const given = job({ web: true, workspace: { folder: "C:/attempt/source", readOnly: [], writable: true } });
  const args = claudeArguments(given);
  equal(args[args.indexOf("--tools") + 1], "Read,Grep,Glob,Edit,Write,WebSearch,WebFetch");
  equal(args[args.indexOf("--allowedTools") + 1], "WebSearch,WebFetch");
});

test("a job past its time limit is stopped and fails as timeout", async () => {
  const given = job({ choice: { provider: "claude", model: null, effort: "low", timeoutMinutes: 0.0005 } });
  const { result: outcome } = await runWith([{ lines: [init()], code: 0, hang: true }], {}, given);
  const failure = failureOf(outcome);
  equal(failure.kind, "timeout");
  ok(/longer than 0.0005 minutes/.test(failure.message));
});

test("a stopped run stops the job and is a setup error; an aborted signal starts nothing", async () => {
  const controller = new AbortController();
  const fake = fakeSpawn([{ lines: [init()], code: 0, hang: true }]);
  const adapter = new ClaudeAdapter("claude", {}, fake.spawn, stopFake);
  const running = adapter.run(job({ signal: controller.signal }));
  setTimeout(() => controller.abort(), 20);
  await rejects(running, SetupError);
  const none = fakeSpawn([]);
  await rejects(new ClaudeAdapter("claude", {}, none.spawn, stopFake).run(job({ signal: AbortSignal.abort() })), SetupError);
  equal(none.calls.length, 0);
});

test("the job's log folder is created", async () => {
  const given = job();
  await runWith([{ lines: [init(), result({ structured_output: { answer: 1 } })], code: 0 }], {}, given);
  ok(existsSync(given.logFile));
});

test("usage is null when the result lacks a count, never zero tokens", async () => {
  const truncated = await runWith([{ lines: [init(), result({ structured_output: { answer: 1 }, usage: { input_tokens: 10, output_tokens: 5 } })], code: 0 }]);
  ok(truncated.result.ok);
  equal(truncated.result.usage, null);
  const none = await runWith([{ lines: [init(), result({ structured_output: { answer: 1 }, usage: undefined })], code: 0 }]);
  equal(none.result.usage, null);
});

test("an HTTP status of 429 is a usage limit, a refused connection is not a refusal", async () => {
  const limited = await runWith([{ lines: [init(), result({ is_error: true, subtype: "error_during_execution", result: "Too many requests", api_error_status: 429 })], code: 1 }]);
  equal(failureOf(limited.result).kind, "quota_exhausted");
  const offline = await runWith([{ lines: [], stderr: "connect ECONNREFUSED 127.0.0.1:8080: Connection refused", code: 1 }]);
  equal(failureOf(offline.result).kind, "infra");
});

test("a CLI that only exists as a script shim fails as infra with what to set, before any process starts", async () => {
  const fake = fakeSpawn([]);
  const adapter = new ClaudeAdapter("claude", {}, fake.spawn, stopFake, undefined, () => ({ problem: "claude.cmd is a script shim" }));
  const failure = failureOf(await adapter.run(job()));
  equal(failure.kind, "infra");
  ok(/script shim/.test(failure.message));
  equal(fake.calls.length, 0);
});

test("the resolved program is the one that starts", async () => {
  const fake = fakeSpawn([{ lines: [init(), result({ structured_output: { answer: 1 } })], code: 0 }]);
  const adapter = new ClaudeAdapter("claude", {}, fake.spawn, stopFake, undefined, () => ({ path: "C:/found/claude.exe" }));
  ok((await adapter.run(job())).ok);
  equal(fake.calls[0]!.command, "C:/found/claude.exe");
});

test("a crash without a result is classified from the CLI's own words, not from model text or file contents in the stream", async () => {
  const read = JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "// the usage limit reached message, weekly limit, content policy" }] } });
  const said = JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "I hit your usage limit" }] } });
  const crash = await runWith([{ lines: [init(), read, said], stderr: "Segmentation fault", code: 3 }]);
  equal(failureOf(crash.result).kind, "infra");
  const reported = await runWith([{ lines: [init(), JSON.stringify({ type: "error", error: { message: "Claude AI usage limit reached|1790886000" } })], code: 1 }]);
  equal(failureOf(reported.result).kind, "quota_exhausted");
});

/** The stream lines of Read calls: the assistant's requests, then the user event with their results (`failed` ones are errors). */
const reads = (paths: string[], failed: string[] = []) => [
  JSON.stringify({ type: "assistant", message: { content: paths.map((file_path, index) => ({ type: "tool_use", id: `read-${index}`, name: "Read", input: { file_path } })) } }),
  JSON.stringify({ type: "user", message: { content: paths.map((file_path, index) => ({ type: "tool_result", tool_use_id: `read-${index}`, ...(failed.includes(file_path) ? { is_error: true } : {}) })) } }),
];

test("the evidence images are listed in the prompt and the model must open every one with a Read that succeeds", async () => {
  const folder = mkdtempSync(join(tmpdir(), "workflow-claude-"));
  const images = [join(folder, "evidence", "1-canonical.png"), join(folder, "evidence", "1-candidate.png")];
  const answer = result({ structured_output: { answer: 1 } });
  const seen = await runWith([{ lines: [init(), ...reads(images), answer], code: 0 }], {}, job({ images }));
  ok(seen.result.ok);
  ok(seen.calls[0]!.input.startsWith("What is the answer?") && images.every((image) => seen.calls[0]!.input.includes(`- ${image}`)));
  // A relative path counts when it names the file, whatever its letter case on Windows.
  const relative = await runWith([{ lines: [init(), ...reads(["evidence/1-canonical.png", images[1]!.toUpperCase()]), answer], code: 0 }], {}, job({ images, workspace: { folder, readOnly: [] } }));
  ok(relative.result.ok);
  const skipped = await runWith([{ lines: [init(), ...reads([images[0]!]), answer], code: 0 }], {}, job({ images }));
  const failure = failureOf(skipped.result);
  equal(failure.kind, "invalid_output");
  ok(/without a successful Read of 1 of 2 evidence images/.test(failure.message) && failure.message.includes("1-candidate.png"));
  // A Read that was requested and failed (a denial, an unreadable image) did not show the model the crop.
  const failed = await runWith([{ lines: [init(), ...reads(images, [images[1]!]), answer], code: 0 }], {}, job({ images }));
  const failedFailure = failureOf(failed.result);
  equal(failedFailure.kind, "invalid_output");
  ok(/1 of 2 evidence images/.test(failedFailure.message) && failedFailure.message.includes("1-candidate.png"));
  // A request that never got a result does not count either.
  const unanswered = await runWith([{ lines: [init(), reads(images)[0]!, answer], code: 0 }], {}, job({ images }));
  equal(failureOf(unanswered.result).kind, "invalid_output");
});

test("a job log that cannot be created or written is a setup error naming the file, not an unhandled stream error", async () => {
  const folder = mkdtempSync(join(tmpdir(), "workflow-claude-"));
  const answer = result({ structured_output: { answer: 1 } });
  // The log file is a folder: the stream fails when it opens.
  await rejects(runWith([{ lines: [init(), answer], code: 0 }], {}, job({ logFile: folder })), (error: Error) => error instanceof SetupError && error.message.includes(folder));
  // The log's folder cannot be created because a file is in its place.
  const file = join(folder, "a-file");
  writeFileSync(file, "x");
  await rejects(runWith([{ lines: [init(), answer], code: 0 }], {}, job({ logFile: join(file, "logs", "claude.jsonl") })), (error: Error) => error instanceof SetupError && /cannot be created/.test(error.message));
});

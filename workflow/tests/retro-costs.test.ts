import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addedUsage } from "../src/agents/usage.js";
import { readRecord, type EvalRecord } from "../src/evals/eval-record.js";
import { SetupError } from "../src/host/setup-error.js";
import { workflowPaths } from "../src/paths.js";
import { costReport } from "../src/retro/costs.js";
import { jobCost } from "../src/retro/job-cost.js";
import { runRetroCommand } from "../src/retro/retro-commands.js";
import { recordedGoals } from "../src/retro/run-goals.js";
import { recordAbility } from "../src/self/ability-history.js";
import { record, writeFile } from "./eval-fixtures.js";

const million = 1_000_000;
const usage = { inputTokens: million, cachedInputTokens: 0, outputTokens: 0, costUsd: null };
const agent = (provider: EvalRecord["agent"]["provider"], model: string | null) => ({ provider, model, effort: "high" as const });
const cost = (usd: number | null) => ({ usage: usd === null ? null : { ...usage, costUsd: usd } });
let made = 0;
const job = (overrides: Partial<EvalRecord>) => record({ recordId: `job-${made++}`, ...overrides });
const cents = (value: number | null) => (value === null ? null : Math.round(value * 100) / 100);

test("a reported cost is taken as it is, and a missing one is worked out from the tokens", () => {
  deepStrictEqual(jobCost(record(cost(0.25))), { usd: 0.25, source: "reported" });
  const priced = (model: string | null, tokens: object, provider: "claude-api" | "claude" = "claude-api") =>
    cents(jobCost(record({ agent: agent(provider, model), usage: { ...usage, ...tokens } })).usd);
  equal(priced("claude-opus-5-6", {}), 4);
  equal(priced("opus", {}), 4);
  equal(priced(null, {}), 4);
  equal(priced("claude-fable-5-2", { outputTokens: million }), 48);
  equal(priced("claude-sonnet-5-6", { cachedInputTokens: million }), 0.1);
  equal(priced("claude-opus-5-6", { cacheWriteTokens: million }), 5);
});

test("a long job is not priced as one long request", () => {
  const price = (tokens: number) =>
    jobCost(record({ agent: agent("claude-api", "claude-haiku-5-5"), usage: { ...usage, inputTokens: tokens } })).usd!;
  ok(Math.abs(price(million) / price(1000) - 1000) < 0.001);
});

test("a job without tokens, a named model or a price has no known cost", () => {
  const unknown = { usd: null, source: "unknown" };
  deepStrictEqual(jobCost(record(cost(null))), unknown);
  deepStrictEqual(jobCost(record({ agent: agent("claude", null), usage })), unknown);
  deepStrictEqual(jobCost(record({ agent: agent("codex", null), usage })), unknown);
  deepStrictEqual(jobCost(record({ agent: agent("claude-api", "no-such-model"), usage })), unknown);
});

test("tokens written to the cache are added up and stored, and a record without them is read", () => {
  const first = { ...usage, cacheWriteTokens: 5 };
  deepStrictEqual(addedUsage(first, first), { ...usage, inputTokens: 2 * million, cacheWriteTokens: 10 });
  deepStrictEqual(addedUsage(first, usage), { ...usage, inputTokens: 2 * million });
  deepStrictEqual(readRecord(record({ usage: first })).usage, first);
  deepStrictEqual(readRecord(record({ usage })).usage, usage);
});

test("costs are summed by job kind, block and goal, the most expensive first", () => {
  const cluster = (id: string) => ({ subject: { kind: "discrepancy-cluster" as const, id } });
  const report = costReport(
    [
      job({ ...cost(1), ...cluster("a") }),
      job({ ...cost(2), ...cluster("a"), jobKind: "challenge" }),
      job({ ...cost(7), ...cluster("b") }),
      job({ ...cost(4), jobKind: "rank", threadId: "disc-1" }),
      job({ ...cost(8), jobKind: "scenario", threadId: "disc-1", ...cluster("x") }),
      job({ ...cost(null), jobKind: "scenario", threadId: "disc-1", ...cluster("y") }),
      job({ ...cost(0.5), origin: "eval-run", threadId: "run-1" }),
    ],
    (item) => (item.origin === "eval-run" ? null : item.threadId === "disc-1" ? "coverage" : undefined),
  );
  const short = (groups: typeof report.byJob) =>
    groups.map(({ name, jobs, pieces, usd, medianUsd, unknown }) => [name, jobs, pieces, usd, medianUsd, unknown]);
  deepStrictEqual(short([report.total]), [["all", 7, 7, 22.5, 3, 1]]);
  equal(report.computedUsd, 0);
  deepStrictEqual(short(report.byJob), [
    ["hypothesis", 2, 2, 8, 4, 0],
    ["scenario", 2, 2, 8, 8, 1],
    ["rank", 1, 1, 4, 4, 0],
    ["challenge", 1, 1, 2, 2, 0],
    ["hypothesis in evals", 1, 1, 0.5, 0.5, 0],
  ]);
  deepStrictEqual(short(report.byBlock), [
    ["discovery", 3, 1, 12, 12, 1],
    ["diagnosis", 3, 2, 10, 5, 0],
    ["eval run", 1, 1, 0.5, 0.5, 0],
  ]);
  deepStrictEqual(report.byGoal.map((group) => [group.name, group.usd]), [
    ["goal coverage", 12],
    ["not recorded", 10],
    ["no goal", 0.5],
  ]);
});

test("a job's goal is its thread's, and the coverage goal's while that one waits for it", () => {
  const root = mkdtempSync(join(tmpdir(), "retro-goals-"));
  try {
    const outcome = (thread: string, goal: object | null) =>
      writeFile(root, `out/workflow/threads/${thread}/outcome.json`, JSON.stringify({ goal }));
    outcome("wf-waits", { name: "model", coverage: { goal: "coverage", met: false } });
    outcome("wf-works", { name: "model", coverage: { goal: "coverage", met: true } });
    outcome("wf-none", null);
    recordAbility(join(root, "out", "self"), {
      abilityId: "ability-1", loopId: "loop-1", thread: "wf-waits", signature: "s", title: "", outcome: "merged",
      startedUtc: "t", endedUtc: null, reason: null, pullRequest: null, commit: null,
    });
    const goals = recordedGoals(workflowPaths(root));
    const of = (threadId: string, more: Partial<EvalRecord> = {}) => goals(record({ threadId, ...more }));
    equal(of("disc-wf-waits", { jobKind: "scenario" }), "coverage");
    equal(of("disc-wf-waits-ahead", { jobKind: "rank" }), "coverage");
    equal(of("disc-wf-works", { jobKind: "rank" }), "model");
    equal(of("wf-waits"), "model");
    equal(of("wf-none"), null);
    equal(of("wf-running"), undefined);
    equal(of("wf-running", { goal: "model" }), "model");
    equal(of("wf-waits", { goal: null }), null);
    const own = { jobKind: "self-dev" as const, subject: { kind: "self-repair" as const, id: "x" } };
    equal(of("ability-1", own), "coverage");
    equal(of("self-1", own), null);
    equal(of("run-1", { origin: "eval-run" }), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the command prints the costs, of the last days when asked", async () => {
  const lines: string[] = [];
  const at = (day: number) => ({ finishedUtc: `2026-10-0${day}T00:00:00.000Z` });
  const context = {
    records: async () => [
      job({ ...cost(1), ...at(1) }),
      job({ ...at(8), agent: agent("claude-api", "claude-opus-5-6"), usage }),
      job({ ...at(8), usage: null }),
    ],
    ends: () => () => true,
    goals: () => () => "model",
    openGoals: () => new Set<string>(),
    retros: () => [],
    findings: () => [],
    retro: () => Promise.reject(new Error("no retro was asked for")),
    settings: () => ({ retro: { default: { after: [5], thenEvery: 5 }, jobs: {}, tasks: {} } }),
    now: () => new Date("2026-10-09T00:00:00.000Z"),
    log: (line: string) => void lines.push(line),
  };
  equal(await runRetroCommand(["costs"], context), 0);
  deepStrictEqual(lines.splice(0), [
    "3 jobs cost $5.00 at API prices; the cost of 1 is not known.",
    "Providers reported $1.00 of it; $4.00 is worked out from tokens.",
    "By job:",
    "  hypothesis: $5.00, 3 jobs, median $2.50; the cost of 1 is not known",
    "By block:",
    "  diagnosis: $5.00, 1 block with 3 jobs, median $5.00; the cost of 1 is not known",
    "By goal:",
    "  goal model: $5.00, 3 jobs, median $2.50; the cost of 1 is not known",
  ]);
  await runRetroCommand(["costs", "--days", "3"], context);
  equal(lines[0], "2 jobs cost $4.00 at API prices; the cost of 1 is not known.");
  await rejects(runRetroCommand(["costs", "--days", "0"], context), SetupError);
  await rejects(runRetroCommand(["toString"], context), SetupError);
});

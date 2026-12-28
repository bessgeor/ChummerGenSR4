import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { jobKinds } from "../src/agents/agent-job.js";
import type { EvalRecord } from "../src/evals/eval-record.js";
import { SetupError } from "../src/host/setup-error.js";
import { workflowPaths } from "../src/paths.js";
import { runRetroCommand } from "../src/retro/retro-commands.js";
import { nextRetroAt, runCounts } from "../src/retro/run-counts.js";
import { recordedEnds } from "../src/retro/run-ends.js";
import { taskKinds } from "../src/retro/task-kinds.js";
import { recordAbility, type Ability } from "../src/self/ability-history.js";
import { recordRepair, type Repair } from "../src/self/failure.js";
import { record } from "./eval-fixtures.js";

const now = new Date("2026-10-10T00:00:00.000Z");
const numbers = { after: [5, 10, 20, 40], thenEvery: 40 };
const claude = (model: string) => ({ provider: "claude" as const, model, effort: "medium" as const });

/** The nth run of a job kind, finished n minutes after the first of October. */
const run = (n: number, overrides: Partial<EvalRecord> = {}): EvalRecord =>
  record({
    recordId: `run-${n}`,
    finishedUtc: new Date(Date.UTC(2026, 9, 1, 0, n)).toISOString(),
    ...overrides,
  });
const countsOf = (records: readonly EvalRecord[], jobKind: EvalRecord["jobKind"] = "hypothesis") => {
  const found = runCounts(records, () => true, now).find((counts) => counts.topic === jobKind)!;
  return { ...found, counted: found.counted.map((item) => item.recordId) };
};

test("the next retro follows the listed counts and then every step after the last of them", () => {
  const next = [0, 4, 5, 7, 20, 40, 41, 79, 80, 200].map((last) => nextRetroAt(numbers, last));
  deepStrictEqual(next, [5, 5, 10, 10, 40, 80, 80, 80, 120, 240]);
});

test("runs of evals and runs that were cut short do not count, and a failed answer does", () => {
  const ended = (status: EvalRecord["result"]["status"]) => ({ result: { status, message: "why" } });
  const counts = countsOf([
    run(3),
    run(1),
    run(2, ended("invalid_output")),
    run(4, ended("timeout")),
    run(5, ended("infra")),
    run(6, ended("quota_exhausted")),
    run(7, { origin: "eval-run" }),
    run(8, { jobKind: "challenge" }),
  ]);
  deepStrictEqual(counts, {
    topic: "hypothesis",
    all: 6,
    cutShort: 2,
    earlier: 0,
    open: [],
    counted: ["run-1", "run-2", "run-3", "run-4"],
  });
});

test("a new prompt version or model starts the count again, a tuning and a size difference do not", () => {
  const tuned = countsOf([
    run(1),
    run(2, { promptVersion: "hypothesis-v2+size-v1" }),
    run(3, { promptVersion: "hypothesis-v2+0123456789abcdef" }),
  ]);
  equal(tuned.counted.length, 3);
  const version = countsOf([run(1), run(2), run(3, { promptVersion: "hypothesis-v3" })]);
  deepStrictEqual([version.earlier, version.counted], [2, ["run-3"]]);
  const model = countsOf([run(1), run(2, { agent: claude("a") }), run(3, { agent: claude("a") })]);
  deepStrictEqual([model.earlier, model.counted], [1, ["run-2", "run-3"]]);
});

test("the prompts of one job kind take turns, each with its own model, without starting it again", () => {
  const plan = { jobKind: "repair" as const, promptVersion: "repair-plan-v2", agent: claude("a") };
  const task = { jobKind: "repair" as const, promptVersion: "repair-task-v2", agent: claude("b") };
  equal(countsOf([run(1, plan), run(2, task), run(3, plan), run(4, task)], "repair").earlier, 0);
});

test("a run waits for what follows from it, and counts after two days when nothing records an end", () => {
  const recent = (n: number) => run(n, { finishedUtc: "2026-10-09T12:00:00.000Z" });
  const ends = new Map([["run-1", true], ["run-2", false], ["run-5", false]]);
  const [counts] = runCounts(
    [recent(1), recent(2), recent(3), run(4), run(5)],
    (item) => ends.get(item.recordId) ?? null,
    now,
  );
  deepStrictEqual([counts!.open.length, counts!.counted.map((item) => item.recordId)], [3, ["run-4", "run-1"]]);
});

test("ends are read from the threads' last documents and from the histories of the harness's own work", () => {
  const root = mkdtempSync(join(tmpdir(), "retro-ends-"));
  try {
    const paths = workflowPaths(root);
    for (const path of [
      join(paths.threadFolder("wf-ended"), "outcome.json"),
      join(root, "out", "discovery", "threads", "disc-ended", "discovery.json"),
    ]) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, "{}");
    }
    const work = { loopId: "loop-1", signature: "s", startedUtc: "t", endedUtc: null, reason: null };
    const change = { pullRequest: null, commit: null };
    const ability = (abilityId: string, outcome: Ability["outcome"]) =>
      recordAbility(join(root, "out", "self"), { ...work, ...change, abilityId, outcome, thread: "wf", title: "" });
    const repair = (repairId: string, outcome: Repair["outcome"]) =>
      recordRepair(join(root, "out", "self"), { ...work, ...change, repairId, outcome });
    ability("ability-merged", "merged");
    ability("ability-proposed", "proposed");
    ability("ability-running", "running");
    repair("self-given-up", "gave_up");
    repair("self-waiting", "waiting");

    const ends = recordedEnds(paths);
    const of = (threadId: string) => ends(run(1, { threadId }));
    deepStrictEqual(["wf-ended", "disc-ended", "wf-other"].map(of), [true, true, null]);
    deepStrictEqual(
      ["ability-merged", "ability-proposed", "ability-running", "self-given-up", "self-waiting"].map(of),
      [true, false, null, true, false],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the command says for every job kind how many runs count and when its retro is due", async () => {
  const lines: string[] = [];
  const context = {
    records: async () => [
      ...[1, 2, 3, 4, 5].map((n) => run(n)),
      run(6, { result: { status: "infra", message: "gone" } }),
      run(7, { jobKind: "rank" }),
    ],
    ends: () => () => true,
    goals: () => () => null,
    openGoals: () => new Set<string>(),
    retros: () => [],
    findings: () => [],
    retro: () => Promise.reject(new Error("no retro was asked for")),
    settings: () => ({ retro: { default: numbers, jobs: {}, tasks: {} } }),
    now: () => now,
    log: (line: string) => void lines.push(line),
  };
  equal(await runRetroCommand(["counts"], context), 0);
  equal(lines.length, jobKinds.length + taskKinds.length);
  deepStrictEqual(lines.filter((line) => !/: no (?:runs|tasks)$/.test(line)), [
    "hypothesis: 5 of 6 runs count (1 cut short); a retro is due",
    "rank: 1 of 1 runs count; next retro at 5, 4 to go",
    // The runs have one thread and one subject.
    "fix: 1 of 1 tasks count; next retro at 5, 4 to go",
    "discovery: 1 of 1 tasks count; next retro at 5, 4 to go",
  ]);
  await rejects(runRetroCommand([], context), SetupError);
  await rejects(runRetroCommand(["counts", "--all"], context), SetupError);
});

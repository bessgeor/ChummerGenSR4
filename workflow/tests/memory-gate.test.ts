import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import { notStarted, type AgentJob, type AgentResult, type AgentRunner } from "../src/agents/agent-job.js";
import { PooledAgentRunner } from "../src/agents/pooled-agent-runner.js";
import { CpuPool } from "../src/host/cpu-pool.js";
import { MemoryGate } from "../src/host/memory-gate.js";
import { SetupError } from "../src/host/setup-error.js";

const mb = 1024 * 1024;
const tick = () => new Promise((resolve) => setImmediate(resolve));

/**
 * A gate over free memory the test sets, on a fake clock: a pause moves the clock and waits until the test calls
 * `advance`, so the test decides when each poll happens.
 */
function scripted(free: number, settings = { minFreeMegabytes: 1000, pollSeconds: 15 }, totalMegabytes = 16_000) {
  const lines: string[] = [];
  const state = { free, clock: 0 };
  const sleepers: { until: number; resolve: () => void; reject: (error: Error) => void }[] = [];
  const pause = (milliseconds: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    const sleeper = { until: state.clock + milliseconds, resolve, reject: (error: Error) => reject(error) };
    sleepers.push(sleeper);
    signal?.addEventListener("abort", () => {
      sleepers.splice(sleepers.indexOf(sleeper), 1);
      reject(new Error("aborted"));
    }, { once: true });
  });
  const gate = new MemoryGate(settings, (line) => lines.push(line), () => state.free * mb, pause, () => state.clock, totalMegabytes * mb);
  /** Moves the clock and wakes every pause that is due, then lets the waiters run. */
  const advance = async (milliseconds: number) => {
    state.clock += milliseconds;
    for (const sleeper of sleepers.filter((item) => item.until <= state.clock)) {
      sleepers.splice(sleepers.indexOf(sleeper), 1);
      sleeper.resolve();
    }
    for (let index = 0; index < 5; index++) await tick();
  };
  return { gate, lines, state, advance, sleeping: () => sleepers.length };
}

test("work starts at once while memory is enough", async () => {
  const { gate, lines } = scripted(4000);
  await gate.wait("job");
  deepStrictEqual(lines, []);
});

test("work waits while memory is short, says so once, and starts when it recovers", async () => {
  const { gate, lines, state, advance } = scripted(500);
  let started = false;
  const waiting = gate.wait("repair d-1").then(() => { started = true; });
  await advance(15_000);
  await advance(15_000);
  equal(started, false);
  state.free = 1500;
  await advance(15_000);
  await waiting;
  equal(lines.length, 2);
  ok(lines[0]!.startsWith("repair d-1: waiting for memory: 500 MB free, below the 1000 MB"), lines[0]);
  ok(lines[1]!.includes("memory recovered (1500 MB free)"), lines[1]);
});

test("after a hold, waiters start one at a time, a poll apart, and the first starts at once", async () => {
  const { gate, state, advance } = scripted(500);
  const started: string[] = [];
  const first = gate.wait("first").then(() => started.push("first"));
  const second = gate.wait("second").then(() => started.push("second"));
  await tick();
  state.free = 2000;
  await advance(15_000);
  deepStrictEqual(started, ["first"]);
  await advance(14_000);
  deepStrictEqual(started, ["first"]);
  await advance(1_000);
  deepStrictEqual(started, ["first", "second"]);
  await Promise.all([first, second]);
  // New work right after the hold waits out the space too; once it passed, work starts at once again.
  const late = gate.wait("late").then(() => started.push("late"));
  await tick();
  deepStrictEqual(started, ["first", "second"]);
  await advance(15_000);
  await late;
  await advance(15_000);
  await gate.wait("later");
});

test("a waiter stopped behind another is released at once, and the others go on", async () => {
  const { gate, state, advance } = scripted(500);
  const head = gate.wait("head");
  const controller = new AbortController();
  const queued = gate.wait("queued", { signal: controller.signal });
  const behind = gate.wait("behind");
  controller.abort();
  await rejects(queued, (error: unknown) => error instanceof SetupError && /queued: not started because the run was stopped/.test(error.message));
  state.free = 2000;
  await advance(15_000);
  await head;
  await advance(15_000);
  await behind;
});

test("a stopped waiter does not start when its turn comes, even with memory enough", async () => {
  const { gate, state, advance } = scripted(500);
  const head = gate.wait("head");
  const controller = new AbortController();
  const queued = gate.wait("queued", { signal: controller.signal });
  state.free = 2000;
  controller.abort();
  await rejects(queued, SetupError);
  await advance(15_000);
  await head;
});

test("a waiter that is no longer wanted stops waiting at once", async () => {
  const { gate, advance } = scripted(500);
  let wanted = true;
  const waiting = gate.wait("job", { giveUp: () => !wanted });
  await advance(15_000);
  wanted = false;
  await advance(15_000);
  await waiting;
});

test("a gate of 0 MB never holds anything, and a threshold above half the memory is lowered to it", async () => {
  const open = new MemoryGate({ minFreeMegabytes: 0, pollSeconds: 1 }, () => { throw new Error("no log"); }, () => 0);
  await open.wait("job");
  const { gate, lines } = scripted(500, { minFreeMegabytes: 6000, pollSeconds: 15 }, 8000);
  equal(gate.minFreeMegabytes, 4000);
  ok(lines[0]!.includes("more than half of this machine's memory"), lines[0]);
});

test("model jobs and CPU work wait at the gate before they start, holding their place, and mayStart comes after", async () => {
  const { gate, state, advance } = scripted(500);
  const started: string[] = [];
  const adapter: AgentRunner = {
    async run<T>(job: AgentJob<T>): Promise<AgentResult<T>> {
      started.push(job.label);
      return { ok: true, output: {} as T, usage: null, durationMs: 1, sessionId: null };
    },
  };
  const runner = new PooledAgentRunner({ claude: adapter, codex: adapter, "claude-api": adapter }, 1, gate);
  const asked: number[] = [];
  const job = { label: "hypothesis d-1", choice: { provider: "claude" }, mayStart: () => { asked.push(state.free); return true; } } as unknown as AgentJob<unknown>;
  const pending = runner.run(job);
  await advance(15_000);
  deepStrictEqual([started, asked], [[], []]);
  state.free = 2000;
  await advance(15_000);
  ok((await pending) !== notStarted);
  deepStrictEqual([started, asked], [["hypothesis d-1"], [2000]]);

  state.free = 500;
  await advance(15_000);
  const pool = new CpuPool(1, gate);
  let ran = false;
  const work = pool.run(async () => { ran = true; }, { label: "build" });
  await advance(15_000);
  equal(ran, false);
  state.free = 2000;
  await advance(15_000);
  await work;
  equal(ran, true);
});

test("the process gate is made once from the first settings, and a reset makes a new one", async () => {
  const { processMemoryGate, resetProcessMemoryGate } = await import("../src/host/memory-gate.js");
  resetProcessMemoryGate();
  const first = processMemoryGate({ minFreeMegabytes: 1 }, () => undefined);
  equal(processMemoryGate({ minFreeMegabytes: 2 }, () => undefined), first);
  equal(first.settings.minFreeMegabytes, 1);
  resetProcessMemoryGate();
  ok(processMemoryGate(undefined, () => undefined) !== first);
  resetProcessMemoryGate();
});

import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import { notStarted, type AgentJob, type AgentResult, type AgentRunner } from "../src/agents/agent-job.js";
import { PooledAgentRunner } from "../src/agents/pooled-agent-runner.js";
import { CpuPool } from "../src/host/cpu-pool.js";
import { MemoryGate } from "../src/host/memory-gate.js";
import { SetupError } from "../src/host/setup-error.js";

const mb = 1024 * 1024;

/** A gate over a scripted amount of free memory whose pauses take no time but let other work run. */
function scripted(freeMegabytes: number[]) {
  const lines: string[] = [];
  let free = freeMegabytes.shift()!;
  const gate = new MemoryGate({ minFreeMegabytes: 1000, pollSeconds: 15 }, (line) => lines.push(line), () => free * mb, async (_milliseconds, signal) => {
    await new Promise((resolve) => setImmediate(resolve));
    if (signal?.aborted === true) throw new SetupError("stopped");
    if (freeMegabytes.length > 0) free = freeMegabytes.shift()!;
  });
  return { gate, lines, setFree: (value: number) => { free = value; } };
}

test("work starts at once while memory is enough", async () => {
  const { gate, lines } = scripted([4000]);
  await gate.wait("job");
  deepStrictEqual(lines, []);
});

test("work waits while memory is short, says so once, and starts when it recovers", async () => {
  const { gate, lines } = scripted([500, 600, 700, 1500]);
  await gate.wait("repair d-1");
  equal(lines.length, 2);
  ok(lines[0]!.startsWith("repair d-1: waiting for memory: 500 MB free, below the 1000 MB"), lines[0]);
  ok(lines[1]!.includes("memory recovered (1500 MB free)"), lines[1]);
});

test("a stopped run ends the wait with a setup error, and the waiters behind it go on", async () => {
  const { gate, setFree } = scripted([500]);
  const controller = new AbortController();
  const first = gate.wait("first", controller.signal);
  const second = gate.wait("second");
  controller.abort();
  await rejects(first, (error: unknown) => error instanceof SetupError && /first: not started because the run was stopped/.test(error.message));
  setFree(2000);
  await second;
});

test("a gate of 0 MB never holds anything", async () => {
  const gate = new MemoryGate({ minFreeMegabytes: 0, pollSeconds: 1 }, () => { throw new Error("no log"); }, () => 0);
  await gate.wait("job");
});

test("model jobs and CPU work wait at the gate before they start, holding their place", async () => {
  const { gate, setFree } = scripted([500]);
  const started: string[] = [];
  const adapter: AgentRunner = {
    async run<T>(job: AgentJob<T>): Promise<AgentResult<T>> {
      started.push(job.label);
      return { ok: true, output: {} as T, usage: null, durationMs: 1, sessionId: null };
    },
  };
  const runner = new PooledAgentRunner({ claude: adapter, codex: adapter, "claude-api": adapter }, 1, gate);
  const job = { label: "hypothesis d-1", choice: { provider: "claude" } } as unknown as AgentJob<unknown>;
  const pending = runner.run(job);
  await new Promise((resolve) => setImmediate(resolve));
  deepStrictEqual(started, []);
  setFree(2000);
  ok((await pending) !== notStarted);
  deepStrictEqual(started, ["hypothesis d-1"]);

  setFree(500);
  const pool = new CpuPool(1, gate);
  let ran = false;
  const work = pool.run(async () => { ran = true; }, { label: "build" });
  await new Promise((resolve) => setImmediate(resolve));
  equal(ran, false);
  setFree(2000);
  await work;
  equal(ran, true);
});

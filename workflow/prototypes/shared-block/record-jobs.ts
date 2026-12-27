import { appendFileSync } from "node:fs";
import { basename } from "node:path";
import { InMemoryStore } from "@langchain/langgraph";
import type { AgentJob } from "../../src/agents/agent-job.js";
import { FakeAgents } from "../../tests/diagnosis-harness.js";

/**
 * Loaded before a test file (`node --import tsx --import <this file> --test <test file>`): writes
 * every model job the test starts, with its whole prompt, and every record it stores to the file
 * JOBS_FILE names. Only what is new in each run is replaced: the random end of a temporary
 * folder's name, thread IDs and commit hashes, which hold the time.
 */
type Operation = { readonly namespace: string[]; readonly key: string; readonly value?: unknown };

const target = process.env["JOBS_FILE"]!;
const file = basename(process.argv[1] ?? "none");

/** Replaces only what is new in each run. */
export const steady = (text: string) =>
  text
    .replace(/(\/tmp\/[a-z-]+-)[A-Za-z0-9]{6}(?![A-Za-z0-9])/g, "$1<random>")
    .replace(/wf-\d{8}T\d{6}Z-[0-9a-f]{8}/g, "wf-<thread>")
    .replace(/(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])/g, "<commit>")
    // The context's hash covers the fixture repository's commit.
    .replace(/"contextHash":"[0-9a-f]{64}"/g, '"contextHash":"<hash>"')
    .replace(/"durationMs":\d+/g, '"durationMs":0');

const write = (entry: object) =>
  appendFileSync(target, `${steady(JSON.stringify({ file, ...entry }))}\n`);

const run = FakeAgents.prototype.run;
FakeAgents.prototype.run = function <T>(this: FakeAgents, job: AgentJob<T>) {
  const mayStart = () => {
    const starts = job.mayStart?.() !== false;
    const { kind, label, prompt, images, workspace, choice, logFile } = job;
    // The time left of a deadline differs by milliseconds from run to run.
    const timeout = Math.ceil(choice.timeoutMinutes);
    write({ job: kind, starts, label, prompt, images, workspace, choice: { ...choice, timeoutMinutes: timeout }, logFile });
    return starts;
  };
  return run.call(this, { ...job, mayStart } as AgentJob<unknown>) as ReturnType<typeof run<T>>;
};

const batch = InMemoryStore.prototype.batch;
InMemoryStore.prototype.batch = function (this: InMemoryStore, operations: readonly Operation[]) {
  for (const operation of operations) {
    if (!("value" in operation) || operation.namespace[0] !== "eval-record") continue;
    const {
      startedUtc: _started, finishedUtc: _finished, durationMs: _duration, contextHash: _hash, ...record
    } = operation.value as Record<string, unknown>;
    write({ record: operation.key, ...record });
  }
  return batch.call(this, operations as Parameters<typeof batch>[0]);
} as unknown as typeof batch;

import { deepStrictEqual, equal, match } from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { JobKind } from "../src/agents/agent-job.js";
import { putRecord, type EvalRecord } from "../src/evals/eval-record.js";
import type { HarnessSettings } from "../src/harness-settings.js";
import { retroBeside, retroWork } from "../src/loop-driver/host-retro.js";
import { dueRetro } from "../src/retro/due-retro.js";
import { readRetros } from "../src/retro/retro-history.js";
import { maySee } from "../src/retro/look-back.js";
import type { RetroDocument } from "../src/retro/retro-schemas.js";
import type { RetroTopic } from "../src/retro/task-kinds.js";
import { SqliteStore } from "../src/store/sqlite-store.js";
import { FakeAgents, type Reply } from "./diagnosis-harness.js";
import { evalContext, record } from "./eval-fixtures.js";

const at = (hour: number) => new Date(Date.UTC(2026, 8, 1, hour)).toISOString();
const settings: HarnessSettings = {
  retro: { default: { after: [2, 4], thenEvery: 4 }, jobs: { rank: { after: [9] } }, tasks: {} },
};

/** `count` runs of a job kind, one an hour. */
const runs = (jobKind: JobKind, count: number, overrides: Partial<EvalRecord> = {}) =>
  Array.from({ length: count }, (_, index) =>
    record({
      recordId: `wf-1/${jobKind}/${index}`,
      jobKind,
      subject: { kind: "self-repair", id: `s-${index}` },
      finishedUtc: at(index),
      ...overrides,
    }),
  );

const retro = (topic: RetroTopic, ended: number, overrides: Partial<RetroDocument> = {}) => ({
  schemaVersion: 2 as const,
  retroId: `retro-${topic}`,
  topic,
  trial: false,
  endedUtc: at(ended),
  record: "r",
  lastUtc: at(1),
  open: [],
  runs: {},
  read: [],
  answer: { outcome: "nothing" as const, reason: "All is well.", findings: [] },
  ...overrides,
});

const due = (records: readonly EvalRecord[], retros: readonly RetroDocument[] = [], hour = 20) =>
  dueRetro(records, () => true, settings, retros, new Date(at(hour)), { ended: [], of: () => null });

test("a retro is due at the job kind's own counts, for the kind that waited the longest", () => {
  const reviews = runs("self-review", 4);
  equal(due(runs("self-review", 1)), null);
  equal(due(reviews), "self-review");
  // Two of its runs were looked back on, so the next number is 4.
  equal(due(runs("self-review", 3), [retro("self-review", 5)]), null);
  equal(due(reviews, [retro("self-review", 5)]), "self-review");
  equal(due(runs("rank", 8)), null);
  const both = [...reviews, ...runs("self-dev", 4)];
  equal(due(both, [retro("self-review", 5)]), "self-dev");
  equal(due(both, [retro("self-review", 5), retro("self-dev", 6)]), "self-review");
  equal(due(both, [retro("self-review", 5, { trial: true }), retro("self-dev", 6)]), "self-review");
});

test("a kind whose new runs are all of the hidden half is not due", () => {
  const cluster = (n: number) => ({ kind: "discrepancy-cluster" as const, id: `d-${n}` });
  const all = Array.from({ length: 40 }, (_, n) =>
    record({ recordId: `h-${n}`, jobKind: "hypothesis", subject: cluster(n), finishedUtc: at(n) }),
  );
  const hidden = all.filter((run) => !maySee(run)).slice(0, 2);
  equal(due(hidden), null);
  equal(due([...hidden, all.find(maySee)!]), "hypothesis");
});

test("after a retro without an answer its job kind waits a day, and another does not", () => {
  const failed = (status: EvalRecord["result"]["status"]) =>
    record({
      recordId: "retro-1/retro/1",
      jobKind: "retro",
      subject: { kind: "job-kind", id: "self-review" },
      finishedUtc: at(10),
      result: { status, message: "no" },
      output: null,
    });
  const reviews = runs("self-review", 4);
  for (const status of ["invalid_output", "refused", "timeout"] as const) {
    equal(due([...reviews, failed(status)]), null);
    equal(due([...reviews, failed(status), ...runs("self-dev", 4)]), "self-dev");
    equal(due([...reviews, failed(status)], [], 34), "self-review");
  }
  for (const status of ["infra", "quota_exhausted"] as const)
    equal(due([...reviews, failed(status)]), "self-review");
});

/** A machine whose store holds five reviews from weeks ago. */
async function machine(reply: Reply) {
  const agents = new FakeAgents(() => reply);
  const host = evalContext({ agents: () => agents });
  for (const part of ["workflow", "parity"])
    mkdirSync(join(host.paths.repositoryRoot, part, "src"), { recursive: true });
  mkdirSync(dirname(host.paths.store), { recursive: true });
  const store = new SqliteStore(host.paths.store);
  for (const run of runs("self-review", 5)) await putRecord(store, run);
  return { agents, store, host: { ...host, store } };
}

test("the loop's retro covers the new runs and is not due again", async () => {
  const { agents, store, host } = await machine({
    answer: { outcome: "nothing", reason: "All is well.", findings: [] },
  });
  const asked: string[] = [];
  const look = () =>
    retroWork(host.paths, host.now, (topic) => {
      asked.push(topic);
      return retroBeside(host, topic);
    });
  const work = look()!;
  equal(work.reason, "a retro of self-review is due");
  match((await work.run(new AbortController().signal)).reason, /of self-review has 0 findings$/);
  deepStrictEqual([asked, agents.calls.length], [["self-review"], 1]);
  deepStrictEqual(readRetros(host.paths).map(({ trial }) => trial), [false]);
  equal(look(), null);
  store.close();
});

test("a retro without an answer says so, and nothing is due without records", async () => {
  const { store, host } = await machine({ failure: { kind: "refused", message: "no" } });
  const ended = await retroBeside(host, "self-review");
  deepStrictEqual(ended, { reason: "the retro of self-review gave no valid answer" });
  store.close();
  const empty = evalContext({}).paths;
  equal(retroWork(empty, () => new Date(), () => Promise.reject(new Error("not asked"))), null);
});

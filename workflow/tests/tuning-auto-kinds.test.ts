import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import { discoveryPaths } from "../src/discovery/discovery-paths.js";
import { discoveryContextHash, ScenarioContextSchema } from "../src/discovery/discovery-context.js";
import { partitionOf } from "../src/evals/dataset.js";
import { runEvalCommand } from "../src/evals/eval-commands.js";
import { listRecords, putRecord, type EvalRecord } from "../src/evals/eval-record.js";
import { workflowPaths } from "../src/paths.js";
import { otherAutoTuningDefaults, readAutoTuning, resolveOtherAutoTunings, type OtherAutoTunings } from "../src/tuning/auto-tuning.js";
import { autoDatasetItems, autoDatasetSeed, autoDatasetTestPercent, measurableRecords, selectedContexts } from "../src/tuning/auto-dataset.js";
import { readActiveFile } from "../src/tuning/active-configuration.js";
import type { Exposure } from "../src/tuning/holdout.js";
import { discoveryHarness, FakeAgents, fixtureCase, type Harness, type Reply } from "./discovery-harness.js";
import { evalContext } from "./eval-fixtures.js";

const act = (type: string, fields: Record<string, unknown> = {}) => ({ type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields });
const plan = { outcome: "plan", reason: "r", plan: {
  case: fixtureCase, expect: [], actions: [act("capture", { name: "common" }), act("selectTab", { name: "Skills" }), act("waitFor", { label: "Karma" }), act("capture", { name: "skills" })],
} };
const abstention = { outcome: "abstain", reason: "r", plan: null };
const rankings = { rankings: [
  { targetId: "frmCreate/tabSkills", score: 0.9, feasibility: "feasible", case: fixtureCase, reason: "r" },
  { targetId: "frmCreate.tabCharacterTabs#selection", score: 0.5, feasibility: "uncertain", case: null, reason: "r" },
] };
const candidate = { outcome: "candidate", reason: "It gave up.", guidance: ["Always give a plan."], context: "inline" };

const partition = (key: string) => partitionOf(autoDatasetSeed, key, autoDatasetTestPercent);
/** A target name in the wanted partition. */
const targetIn = (wanted: string) => Array.from({ length: 50 }, (_, index) => `frmCreate/tab${index}`).find((key) => partition(key) === wanted)!;

/** A discovery thread that proved a scenario, and a copy of it for each of `targets`. */
async function provenThreads(targets: readonly string[]): Promise<Harness> {
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => ({ answer: job.kind === "rank" ? rankings : plan }));
  equal(await harness.run({ targets: 1 }), 0, harness.lines.join("\n"));
  const proven = (await listRecords(harness.store)).find((record) => record.jobKind === "scenario")!;
  const threads = discoveryPaths(harness.out);
  for (const [index, target] of targets.entries()) {
    const threadId = `${proven.threadId}-${index}`;
    cpSync(threads.thread(proven.threadId).root, threads.thread(threadId).root, { recursive: true });
    const path = join(threads.thread(threadId).root, "scenario-1", "context.json");
    const context = ScenarioContextSchema.parse(JSON.parse(readFileSync(path, "utf8")));
    const changed = { ...context, rank: { ...context.rank, reason: `copy for ${target}` } };
    writeFileSync(path, JSON.stringify(changed));
    await putRecord(harness.store, { ...proven, recordId: `${threadId}/scenario/1`, threadId, subject: { ...proven.subject, id: target }, contextHash: discoveryContextHash(changed) });
  }
  return harness;
}

function contextOf(harness: Harness, others: OtherAutoTunings, isTunedRight = true) {
  const agents = new FakeAgents((job: AgentJob<unknown>) => ({ answer: job.kind === "tune" ? candidate : /^PROMPT_VERSION=\S+\+tuned-/.test(job.prompt) === isTunedRight ? plan : abstention }));
  return evalContext({ store: harness.store, agents: () => agents, paths: workflowPaths(harness.out), otherAutoTunings: () => others });
}

const due = (every: number): OtherAutoTunings => ({ scenario: { ...otherAutoTuningDefaults.scenario, every, minPass: 0.1 } });

test("enough proven scenarios make the scenario prompt's tuning due, measured by what the proven plans reached", async () => {
  const harness = await provenThreads([targetIn("test"), targetIn("development")]);
  const context = contextOf(harness, due(3));
  equal(await runEvalCommand(["tune", "auto"], context), 0, context.lines.join("\n"));
  equal(context.lines[0], "Automatic tuning: 3 of 3 new scenario records; due.");
  const state = readAutoTuning(context.paths.evalsFolder);
  deepStrictEqual([state.current, state.tunings.map((tuning) => [tuning.jobKind, tuning.outcome, tuning.settings?.metric])], [null, [["scenario", "activated", "reached"]]]);
  const active = readActiveFile(context.tuningFolder(), "scenario")!;
  deepStrictEqual([active.active.tuning!.guidance, active.active.evidence!.test.metric, active.active.evidence!.test.meanDifference], [["Always give a plan."], "reached", 1]);
  equal(readActiveFile(context.tuningFolder(), "hypothesis"), null);
  // Counted once.
  context.lines.length = 0;
  equal(await runEvalCommand(["tune", "auto", "--job", "scenario"], context), 0);
  deepStrictEqual(context.lines, ["Automatic tuning: 0 of 3 new scenario records; not due."]);
});

test("a candidate that gives up where the prompt in use reaches is not taken", async () => {
  const harness = await provenThreads([targetIn("test"), targetIn("development")]);
  const context = contextOf(harness, due(3), false);
  equal(await runEvalCommand(["tune", "auto"], context), 0, context.lines.join("\n"));
  equal(readAutoTuning(context.paths.evalsFolder).tunings[0]!.outcome, "no_improvement");
  equal(readActiveFile(context.tuningFolder(), "scenario"), null);
});

test("a tuning without an item in a partition ends without a model job, and the next one is counted anew", async () => {
  const missing = partition("frmCreate/tabSkills") === "test" ? "development" : "test";
  const harness = await provenThreads([]);
  const context = contextOf(harness, due(1));
  equal(await runEvalCommand(["tune", "auto"], context), 0, context.lines.join("\n"));
  ok(context.lines.some((line) => line.includes(`no_improvement: the dataset has no item in the ${missing} partition`)), context.lines.join("\n"));
  ok(!context.lines.some((line) => line.startsWith("Eval run")));
  equal(readAutoTuning(context.paths.evalsFolder).current, null);
});

test("records whose thread folder is gone make nothing due, and a job kind the profile turns off cannot be asked for", async () => {
  const harness = await provenThreads([]);
  const elsewhere = { ...contextOf(harness, due(1)), paths: workflowPaths(join(harness.out, "elsewhere")) };
  equal(await runEvalCommand(["tune", "auto"], elsewhere), 0);
  ok(/0 of \d+ new \w+ records; not due/.test(elsewhere.lines[0]!), elsewhere.lines[0]);
  await rejects(Promise.resolve().then(async () => { if (await runEvalCommand(["tune", "auto", "--job", "rank"], elsewhere) !== 0) throw new Error("refused"); }));
});

test("a ranking can be measured once one of its thread's targets was tried, a scenario once it was proven", async () => {
  const harness = await provenThreads([]);
  const count = async () => [(await measurableRecords(harness.store, "rank")).length, (await measurableRecords(harness.store, "scenario")).length];
  deepStrictEqual(await count(), [1, 1]);
  const scenario = (await listRecords(harness.store)).find((record) => record.jobKind === "scenario")!;
  const label = (outcome: "not-proven" | "invalid-plan") => putRecord(harness.store, { ...scenario, labels: { ...scenario.labels, discovery: { ...scenario.labels.discovery!, outcome } } });
  await label("not-proven");
  deepStrictEqual(await count(), [1, 0]);
  await label("invalid-plan");
  deepStrictEqual(await count(), [0, 0]);
});

test("an automatic dataset takes the newest contexts of each partition and no test items that enough candidates saw", () => {
  const records = Array.from({ length: 80 }, (_, index) => ({
    recordId: `r-${index}`, jobKind: "scenario", subject: { kind: "discovery-target", id: `target-${index}` }, contextHash: `context-${index}`, finishedUtc: new Date(index * 60_000).toISOString(),
  }) as unknown as EvalRecord);
  const inPartition = (wanted: string) => records.filter((record) => partition(record.subject.id) === wanted).reverse();
  const newest = [...inPartition("test").slice(0, autoDatasetItems), ...inPartition("development").slice(0, autoDatasetItems)];
  deepStrictEqual([...selectedContexts(records, [])].sort(), newest.map((record) => record.contextHash).sort());
  const [first, second, third] = inPartition("test");
  const exposure = (item: EvalRecord) => ({ jobKind: "scenario", testItems: [item.subject.id] }) as unknown as Exposure;
  const selected = selectedContexts(records, [exposure(first!), exposure(first!), exposure(first!), exposure(second!), exposure(third!), exposure(third!)]);
  deepStrictEqual([first, second, third].map((record) => selected.has(record!.contextHash)), [false, true, false]);
  equal([...selected].length, 2 * autoDatasetItems);
});

test("the profile changes or turns off the other job kinds' tunings", () => {
  deepStrictEqual(resolveOtherAutoTunings(undefined), otherAutoTuningDefaults);
  const changed = resolveOtherAutoTunings({ every: 5, rank: false, scenario: { every: 100 } });
  deepStrictEqual([changed.rank, changed.scenario, changed.challenge], [undefined, { ...otherAutoTuningDefaults.scenario, every: 100 }, otherAutoTuningDefaults.challenge]);
});

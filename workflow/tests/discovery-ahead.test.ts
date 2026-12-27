import { deepStrictEqual, equal, match, ok, rejects } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import { aheadRank, aheadThreadId, takeAhead, writeAhead, type WrittenAhead } from "../src/discovery/ahead.js";
import type { RankContext } from "../src/discovery/discovery-context.js";
import type { DiscoveryDocument } from "../src/discovery/discovery-document.js";
import { discoveryPaths } from "../src/discovery/discovery-paths.js";
import type { DiscoveryOptions } from "../src/discovery/discovery-state.js";
import { aheadDue } from "../src/loop-driver/host-ahead.js";
import type { LoopDocument } from "../src/loop-driver/loop-document.js";
import { baselineThread, discoveryHarness, fixtureCase, type Harness, type Reply } from "./discovery-harness.js";
import { holdLocks } from "./lock-holder.js";

const skills = "frmCreate/tabSkills";
const selection = "frmCreate.tabCharacterTabs#selection";
const thread = "disc-wf-2";
const act = (type: string, fields: Record<string, unknown> = {}) => ({ type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields });
const actions = [act("capture", { name: "common" }), act("selectTab", { name: "Skills" }), act("waitFor", { label: "Karma" }), act("capture", { name: "skills" })];
const ranking = (targetId: string, score: number) => ({ targetId, score, feasibility: "feasible", case: fixtureCase, reason: "r" });
const reply = (job: AgentJob<unknown>): Reply => (job.kind === "rank" ? { answer: { rankings: [ranking(skills, 0.9), ranking(selection, 0.5)] } }
  : { answer: { outcome: "plan", reason: "r", plan: { case: fixtureCase, expect: [], actions } } });

const optionsOf = (harness: Harness, targets = 1): DiscoveryOptions => harness.resolveOptions({
  from: baselineThread, targets, onlyTargets: [], onlyCase: null, caseFile: null, settingsOverlay: null, threshold: null, canonicalCache: null, liveCanonical: true, unattended: false,
});
const documentOf = (path: string) => JSON.parse(readFileSync(path, "utf8")) as DiscoveryDocument;

test("a thread runs the scenarios written ahead for it without asking a model again", async () => {
  const harness = await discoveryHarness(reply);
  const folders = discoveryPaths(harness.out);
  match(await writeAhead(harness.runner, folders, thread, optionsOf(harness)), /wrote its scenarios/);
  deepStrictEqual([harness.agents.calls.length, harness.builds.count, harness.capture.calls.length, existsSync(join(harness.root, "parity", "cases", "registry"))], [2, 0, 0, false]);
  const document = documentOf((await harness.runner.start(thread, optionsOf(harness))).path);
  deepStrictEqual([harness.agents.calls.length, harness.builds.count, harness.capture.calls.length], [2, 1, 1]);
  deepStrictEqual(document.scenarios.map((item) => [item.targetId, item.outcome, item.admission]), [[skills, "proven", "admitted"]]);
  ok(document.scenarios[0]!.record!.startsWith(aheadThreadId(thread)));
  equal(document.modelMilliseconds, 2000);
  deepStrictEqual(document.attempts!.tried, [skills]);
});

test("nothing is written ahead for a thread that started, and a thread asks for what is missing", async () => {
  const harness = await discoveryHarness(reply);
  const folders = discoveryPaths(harness.out);
  await writeAhead(harness.runner, folders, thread, optionsOf(harness));
  const document = documentOf((await harness.runner.start(thread, optionsOf(harness, 2))).path);
  deepStrictEqual(document.targets.selected, [skills, selection]);
  deepStrictEqual(harness.agents.calls.map((call) => call.label), ["rank", `scenario ${skills}`, `scenario ${selection}`]);
  await harness.runner.start("disc-wf-3", optionsOf(harness));
  const calls = harness.agents.calls.length;
  match(await writeAhead(harness.runner, folders, "disc-wf-3", optionsOf(harness)), /got there first/);
  equal(harness.agents.calls.length, calls);
});

test("work cut short goes on where it stopped, and a thread that comes first uses its rank", async () => {
  let isDown = true;
  const harness = await discoveryHarness((job) => (isDown && job.kind === "scenario" ? { failure: { kind: "infra", message: "no network" } } : reply(job)));
  const folders = discoveryPaths(harness.out);
  for (const id of [thread, "disc-wf-3"]) await rejects(writeAhead(harness.runner, folders, id, optionsOf(harness)), /no network/);
  isDown = false;
  await writeAhead(harness.runner, folders, thread, optionsOf(harness));
  const ranks = () => harness.agents.calls.filter((call) => call.kind === "rank").length;
  equal(ranks(), 2);
  await harness.runner.start("disc-wf-3", optionsOf(harness));
  equal(ranks(), 2);
});

test("a thread waits while its scenarios are written, and a killed writer does not hold it up", async () => {
  const harness = await discoveryHarness(reply);
  const folders = discoveryPaths(harness.out);
  const lock = join(folders.root, "ahead.lock");
  mkdirSync(folders.thread(aheadThreadId(thread)).root, { recursive: true });
  const writer = await holdLocks(lock);
  const lines: string[] = [];
  const take = (id: string) => takeAhead(id, { sourceSha256: "s", caseFileSha256: "c" }, folders, async () => ({}), (line) => lines.push(line), undefined, 5);
  equal(await take("disc-other"), null);
  equal(lines.length, 0);
  const taken = take(thread);
  match(await writeAhead(harness.runner, folders, "disc-wf-3", optionsOf(harness)), /another process/);
  match(lines.join(), /waits for the scenarios/);
  await writer.kill();
  equal(await taken, null);
});

test("what was written ahead for another source or other cases is not used", async () => {
  const folders = discoveryPaths((await discoveryHarness(reply)).out);
  mkdirSync(folders.thread(aheadThreadId(thread)).root, { recursive: true });
  const state = { prepared: { sourceSha256: "s", caseFileSha256: "c" }, rankJob: { status: "done", answer: {}, records: ["r"] }, scenarios: { t: { targetId: "t", status: "failed", answer: null } }, agentMilliseconds: 5 } as never;
  const take = (sourceSha256: string, caseFileSha256: string) => takeAhead(thread, { sourceSha256, caseFileSha256 }, folders, async () => state, () => undefined);
  deepStrictEqual([await take("other", "c"), await take("s", "other")], [null, null]);
  deepStrictEqual((await take("s", "c"))!.scenarios, {});
});

test("a rank written ahead loses the targets covered since and is asked anew when a target is missing", () => {
  const ahead = { thread: "a", scenarios: {}, agentMilliseconds: 0, rank: { status: "done", records: ["r"], waiting: null, failure: null, answer: { recordId: "r", output: { rankings: [ranking(skills, 0.9), ranking(selection, 0.5)] } } } } as unknown as WrittenAhead;
  const context = (...targets: string[]) => ({ targets: targets.map((id) => ({ id })), fixtures: [{ case: fixtureCase }] }) as unknown as RankContext;
  deepStrictEqual(aheadRank(ahead, context(selection))!.answer!.output.rankings.map((item) => item.targetId), [selection]);
  equal(aheadRank(ahead, context(selection, "new")), null);
  equal(aheadRank(undefined, context(selection)), null);
});

test("writing ahead is due while a thread runs whose predecessor discovered", async () => {
  const folders = discoveryPaths((await discoveryHarness(reply)).out);
  const loop = (...ended: boolean[]) => ({ iterations: ended.map((isEnded, index) => ({ thread: `wf-${index + 1}`, endedUtc: isEnded ? "2026-12-26T11:00:00Z" : null })) }) as unknown as LoopDocument;
  equal(aheadDue(loop(true, false), folders), null);
  mkdirSync(folders.thread("disc-wf-1").root, { recursive: true });
  writeFileSync(folders.thread("disc-wf-1").document, "{}");
  deepStrictEqual(aheadDue(loop(true, false), folders), { thread: "wf-2", baseline: "wf-1" });
  deepStrictEqual([aheadDue(loop(true, true), folders), aheadDue(loop(false), folders)], [null, null]);
  mkdirSync(folders.thread("disc-wf-2").root, { recursive: true });
  equal(aheadDue(loop(true, false), folders), null);
});

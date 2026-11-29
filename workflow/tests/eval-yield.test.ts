import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import type { ScenarioContext } from "../src/discovery/discovery-context.js";
import { discoveryPaths } from "../src/discovery/discovery-paths.js";
import type { PlanAction } from "../src/discovery/job-schemas.js";
import type { VocabularyClass } from "../src/discovery/plan-vocabulary.js";
import { readRegistry, registryPaths } from "../src/discovery/registry.js";
import { certificatePath, certificateFor, certify } from "../src/evals/certificate.js";
import { compareRuns } from "../src/evals/comparison.js";
import { freezeDiscoveryDataset, type DiscoveryDatasetItem } from "../src/evals/discovery-dataset.js";
import { scoreScenario } from "../src/evals/discovery-scoring.js";
import { runEvalCommand } from "../src/evals/eval-commands.js";
import { listRecords } from "../src/evals/eval-record.js";
import { startEvalRun, type EvalRunDependencies } from "../src/evals/eval-run.js";
import type { CaptureSettings, ScenarioCaptureHost } from "../src/evals/eval-sample.js";
import { requireCapturedYield } from "../src/evals/metrics.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { SetupError } from "../src/host/setup-error.js";
import { cycleOptions } from "../src/tuning/cycle.js";
import { candidateSha256, discoveryHarness, FakeAgents, FakeCapture, fixtureCase, formTree, threadOf, type Harness, type Reply } from "./discovery-harness.js";
import { evalContext } from "./eval-fixtures.js";
import { writeRun } from "./eval-threads.js";

const act = (type: PlanAction["type"], fields: Partial<PlanAction> = {}): PlanAction => ({
  type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields,
});
/** The plan the discovery thread proved: it shows the Skills page. */
const recordedActions = [act("capture", { name: "common" }), act("selectTab", { name: "Skills" }), act("waitFor", { label: "Karma" }), act("capture", { name: "skills" })];
/** The same page with a wait before its last capture: another plan, with the same coverage. */
const changedActions = [...recordedActions.slice(0, 3), act("wait", { milliseconds: 100 }), recordedActions[3]!];
const answer = (actions: PlanAction[] | null) => (actions === null
  ? { outcome: "abstain", reason: "r", plan: null }
  : { outcome: "plan", reason: "r", plan: { case: fixtureCase, expect: [], actions } });
const rankAnswer = { rankings: [
  { targetId: "frmCreate/tabSkills", score: 0.9, feasibility: "feasible", case: fixtureCase, reason: "r" },
  { targetId: "frmCreate.tabCharacterTabs#selection", score: 0.5, feasibility: "uncertain", case: null, reason: "r" },
] };

/** A finished discovery thread whose one scenario was proven. */
async function provenThread(): Promise<Harness> {
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => ({ answer: job.kind === "rank" ? rankAnswer : answer(recordedActions) }));
  equal(await harness.run({ targets: 1 }), 0, harness.lines.join("\n"));
  return harness;
}

/** Freezes the thread's scenario records into one test item. */
async function freeze(harness: Harness, name = "yield") {
  return freezeDiscoveryDataset({
    name, jobKind: "scenario", seed: "s", testPercent: 100, reason: null, datasetsFolder: join(harness.out, "datasets"),
    threadFolder: (id) => discoveryPaths(harness.out).thread(id).root, records: await listRecords(harness.store),
    baselineFolder: (id) => join(harness.out, "threads", id, "inventory"), scopeFile: join(harness.root, "parity", "inventory", "scope.json"),
    now: () => new Date("2026-10-03T13:00:00Z"), log: () => undefined,
  });
}

/** A folder of its own for a fake capture's runs, apart from the discovery thread's. */
function captureOut(): string {
  return mkdtempSync(join(tmpdir(), "eval-capture-"));
}

/** A fake desktop capture over the harness's fake capture runner. */
function captureHost(capture: FakeCapture, built: string | undefined = candidateSha256): ScenarioCaptureHost & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls, candidateSha256: () => built,
    capture: (_settings, caseFile, cases) => {
      calls.push(caseFile);
      return capture.run(caseFile, cases);
    },
  };
}

function captureSettings(harness: Harness): CaptureSettings {
  return { caseFile: join(harness.root, "parity", "cases", "characters.json"), settingsOverlay: null, canonicalCache: null, canonicalCacheSource: "off" };
}

function dependencies(harness: Harness, runsFolder: string, runId: string, host?: ScenarioCaptureHost): EvalRunDependencies & { lines: string[] } {
  const lines: string[] = [];
  return {
    store: harness.store, agents: () => new FakeAgents(() => ({ answer: null })), quota: new QuotaWaiter("p", async () => undefined), runsFolder,
    createScratchFolder, now: () => new Date("2026-10-03T14:00:00Z"), log: (line) => lines.push(line), newRunId: () => runId, lines,
    ...(host === undefined ? {} : { scenarioCapture: host }),
  };
}

/** Runs the dataset's test partition with agents that answer with the given scenario answers in turn. */
async function evalRun(harness: Harness, folder: string, runsFolder: string, runId: string, answers: unknown[], options: { capture?: CaptureSettings; host?: ScenarioCaptureHost } = {}) {
  let next = 0;
  const agents = new FakeAgents(() => ({ answer: answers[next++ % answers.length] }));
  const base = dependencies(harness, runsFolder, runId, options.host);
  const { summary } = await startEvalRun({ ...base, agents: () => agents }, {
    datasetFolder: folder, partition: "test", repeat: answers.length, name: null, settings: resolveAgentSettings(undefined), tuning: null, capture: options.capture ?? null,
  });
  const samples = Array.from({ length: answers.length }, (_, index) => JSON.parse(readFileSync(join(runsFolder, runId, "samples", `${itemOf(folder)}-${index + 1}.json`), "utf8")));
  return { summary, samples, lines: base.lines };
}

function itemOf(folder: string): string {
  return (JSON.parse(readFileSync(join(folder, "dataset.json"), "utf8")) as { items: DiscoveryDatasetItem[] }).items[0]!.itemId;
}

test("a scenario record is labelled with the coverage its capture newly proved, a rank record with no yield", async () => {
  const harness = await provenThread();
  const records = await listRecords(harness.store);
  const scenario = records.find((record) => record.jobKind === "scenario")!;
  const rank = records.find((record) => record.jobKind === "rank")!;
  const entry = readRegistry(registryPaths(harness.root))!.entries[0]!;
  const proved = entry.proofs.controls.length + entry.proofs.interactions.length;
  ok(proved > 0);
  deepStrictEqual([scenario.labels.discovery!.outcome, scenario.labels.discovery!.yield, rank.labels.discovery!.yield], ["proven", proved, null]);
  // The registry held nothing for the source before the thread; a rank record states nothing.
  deepStrictEqual([scenario.labels.discovery!.provedBefore, rank.labels.discovery!.provedBefore], [{ controls: [], interactions: [] }, null]);
  const abstained = await discoveryHarness((job: AgentJob<unknown>): Reply => ({ answer: job.kind === "rank" ? rankAnswer : answer(null) }));
  equal(await abstained.run({ targets: 1 }), 0);
  const label = (await listRecords(abstained.store)).find((record) => record.jobKind === "scenario")!.labels.discovery!;
  deepStrictEqual([label.outcome, label.yield], ["abstained", 0]);
});

test("a frozen scenario item keeps its recorded plan's yield, the acted-on controls of its gold, and its coverage baseline", async () => {
  const harness = await provenThread();
  const { folder, dataset } = await freeze(harness);
  const item = dataset.items[0]!;
  const entry = readRegistry(registryPaths(harness.root))!.entries[0]!;
  deepStrictEqual(item.gold, { kind: "scenario", case: fixtureCase, selectedTabs: ["Skills"], actedControls: [] });
  deepStrictEqual(item.recorded, [{ actionsSha256: entry.actionsSha256, yield: entry.proofs.controls.length + entry.proofs.interactions.length }]);
  // The registry's only entry is the thread's own admission, which was no proof before it.
  deepStrictEqual(item.proved, { controls: [], interactions: [] });
  for (const file of ["source-inventory.json", "coverage-manifest.json", "scope.json"]) ok(existsSync(join(folder, "baselines", item.baseline!, file)), file);
  // Without its baseline thread's inventory an item is frozen without a baseline.
  const gone = await provenThread();
  const lines: string[] = [];
  const frozen = await freezeDiscoveryDataset({
    name: "gone", jobKind: "scenario", seed: "s", testPercent: 100, reason: null, datasetsFolder: join(gone.out, "datasets"),
    threadFolder: (id) => discoveryPaths(gone.out).thread(id).root, records: await listRecords(gone.store), baselineFolder: (id) => join(gone.out, "missing", id),
    scopeFile: join(gone.root, "parity", "inventory", "scope.json"), now: () => new Date("2026-10-03T13:00:00Z"), log: (line) => lines.push(line),
  });
  deepStrictEqual([frozen.dataset.items[0]!.baseline, frozen.dataset.items[0]!.proved], [undefined, undefined]);
  ok(lines.some((line) => /is not frozen/.test(line)), lines.join("\n"));
});

test("a sample takes its yield from the record when its plan is unchanged, has none for a changed plan, and yields 0 for an abstention or an invalid plan", async () => {
  const harness = await provenThread();
  const { folder, dataset } = await freeze(harness);
  const recorded = dataset.items[0]!.recorded![0]!.yield;
  const invalid = answer([act("selectTab", { name: "Nowhere" }), act("capture", { name: "x" })]);
  const { summary, samples } = await evalRun(harness, folder, join(harness.out, "runs-eval"), "er-yield", [answer(recordedActions), answer(changedActions), answer(null), invalid]);
  deepStrictEqual(samples.map((sample) => [sample.yield, sample.yieldFrom, sample.captureRun]), [[recorded, "record", null], [null, null, null], [0, "answer", null], [0, "answer", null]]);
  // One item with three values: one of them above 0.
  deepStrictEqual([summary.metrics.yield.count, summary.metrics.yield.passes], [1, 1 / 3]);
});

test("certify --metric yield refuses a run with a sample without a yield and writes no certificate; activation is refused for it", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const context = evalContext();
  const runs = join(context.paths.evalsFolder, "runs");
  await evalRun(harness, folder, runs, "er-unscored", [answer(recordedActions), answer(changedActions)]);
  throws(() => certify(join(runs, "er-unscored"), { metric: "yield", minPass: 0, maxMeanCostUsd: null }, context.certificatesFolder(), new Date()),
    (error: Error) => error instanceof SetupError && /1 samples without a yield/.test(error.message) && /--capture/.test(error.message));
  // The activation of a tuning reads the same rule as a refusal: the cycle ends rejected instead of stopping.
  const refused = certificateFor(join(runs, "er-unscored"), { metric: "yield", minPass: 0, maxMeanCostUsd: null }, new Date());
  ok("refused" in refused && refused.refused.some((reason) => /1 samples have no yield/.test(reason)), JSON.stringify(refused));
  await rejects(runEvalCommand(["certify", "--run", "er-unscored", "--metric", "yield", "--min-pass", "0"], context), SetupError);
  equal(existsSync(certificatePath(context.certificatesFolder(), "scenario")), false);
  // The same run is certified on valid, which every sample has.
  ok("certificate" in certificateFor(join(runs, "er-unscored"), { metric: "valid", minPass: 0, maxMeanCostUsd: null }, new Date()));
});

test("run --capture captures a changed plan on the built candidate and takes its yield from that capture", async () => {
  const harness = await provenThread();
  const { folder, dataset } = await freeze(harness);
  const recorded = dataset.items[0]!.recorded![0]!.yield;
  const fake = new FakeCapture(captureOut(), (_, capture) => formTree(capture === "common" ? "Common" : "Skills"));
  const host = captureHost(fake);
  const runs = join(harness.out, "runs-eval");
  const { samples, summary, lines } = await evalRun(harness, folder, runs, "er-capture", [answer(changedActions), answer(recordedActions)], { capture: captureSettings(harness), host });
  // The changed plan is captured; the unchanged one keeps the record's yield and is not captured again.
  equal(host.calls.length, 1);
  deepStrictEqual(samples.map((sample) => [sample.yield, sample.yieldFrom, sample.captureRun !== null]), [[recorded, "capture", true], [recorded, "record", false]]);
  ok(host.calls[0]!.startsWith(join(runs, "er-capture", "captures")), host.calls[0]);
  match(lines.join("\n"), /captured in .* \(executed\), yield \d+/);
  deepStrictEqual([summary.metrics.yield.count, summary.metrics.yield.passes], [1, 1]);
  const stored = JSON.parse(readFileSync(join(runs, "er-capture", "run.json"), "utf8"));
  deepStrictEqual(stored.capture, captureSettings(harness));
  ok("certificate" in certificateFor(join(runs, "er-capture"), { metric: "yield", minPass: 0, maxMeanCostUsd: null }, new Date()));
});

test("a captured plan both sides failed the same way yields 0; one the candidate alone failed has no yield", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const tree = (_: string, capture: string) => formTree(capture === "common" ? "Common" : "Skills");
  const runs = join(harness.out, "runs-eval");
  const both = new FakeCapture(captureOut(), tree, { sideFailures: () => ({ canonical: { index: 1, kind: "not-found" }, candidate: { index: 1, kind: "not-found" } }) });
  const plan = await evalRun(harness, folder, runs, "er-failed-plan", [answer(changedActions)], { capture: captureSettings(harness), host: captureHost(both) });
  deepStrictEqual([plan.samples[0].yield, plan.samples[0].yieldFrom], [0, "capture"]);
  const candidate = new FakeCapture(captureOut(), tree, { sideFailures: () => ({ candidate: { index: 1, kind: "timeout" } }) });
  const failed = await evalRun(harness, folder, runs, "er-candidate-failed", [answer(changedActions)], { capture: captureSettings(harness), host: captureHost(candidate) });
  deepStrictEqual([failed.samples[0].yield, failed.samples[0].yieldFrom, failed.samples[0].captureRun !== null], [null, null, true]);
  match(failed.lines.join("\n"), /did not execute \(execution-failed\), so the sample has no yield/);
});

test("run --capture refuses another candidate than the sealed one, a dataset without baselines and a run without the desktop capture", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const runs = join(harness.out, "runs-eval");
  const fake = new FakeCapture(captureOut(), (_, capture) => formTree(capture === "common" ? "Common" : "Skills"));
  await rejects(evalRun(harness, folder, runs, "er-other", [answer(changedActions)], { capture: captureSettings(harness), host: captureHost(fake, "d".repeat(64)) }),
    (error: Error) => error instanceof SetupError && /is not the one 1 dataset items were sealed for/.test(error.message));
  // Checked before any job: the refused run started none.
  equal(existsSync(join(runs, "er-other")), false);
  await rejects(evalRun(harness, folder, runs, "er-no-host", [answer(changedActions)], { capture: captureSettings(harness) }),
    (error: Error) => error instanceof SetupError && /needs the desktop capture/.test(error.message));
  const bare = await provenThread();
  const { folder: withoutBaseline } = await freezeDiscoveryDataset({
    name: "bare", jobKind: "scenario", seed: "s", testPercent: 100, reason: null, datasetsFolder: join(bare.out, "datasets"),
    threadFolder: (id) => discoveryPaths(bare.out).thread(id).root, records: await listRecords(bare.store), baselineFolder: (id) => join(bare.out, "missing", id),
    scopeFile: join(bare.root, "parity", "inventory", "scope.json"), now: () => new Date("2026-10-03T13:00:00Z"), log: () => undefined,
  });
  await rejects(evalRun(bare, withoutBaseline, runs, "er-bare", [answer(changedActions)], { capture: captureSettings(bare), host: captureHost(fake) }),
    (error: Error) => error instanceof SetupError && /coverage baseline frozen with each item/.test(error.message));
  equal(fake.calls.length, 0);
  ok(threadOf(harness.lines).startsWith("disc-"));
});

test("reached needs every control the gold plan acted on, as well as its case and tabs", () => {
  const context = {
    fixtures: [{ case: fixtureCase, mode: "build", form: "frmCreate", file: "Alpha.chum", selectedTabs: [], captures: ["common"] }], tabTexts: { frmCreate: ["Gear"] },
  } as unknown as ScenarioContext;
  const vocabulary: VocabularyClass[] = [{
    name: "frmCreate", scope: "active", tabTexts: ["Gear"], menus: [],
    controls: [{ name: "cmdAddGear", type: "Button", text: "Add Gear", menus: [], dropDownStyle: null, dialogResult: null }],
    bindings: [{ id: "frmCreate.cmdAddGear.Click", control: "cmdAddGear", event: "Click", opens: [], prompts: false, closes: false, unsafe: null }],
  }];
  const item = (actedControls?: string[]): DiscoveryDatasetItem => ({
    itemId: "i", key: "k", contextHash: "0".repeat(64), sourceIdentity: "0".repeat(64), records: ["r"], partition: "test",
    gold: { kind: "scenario", case: fixtureCase, selectedTabs: ["Gear"], ...(actedControls === undefined ? {} : { actedControls }) },
  });
  const clicking = { outcome: "plan" as const, reason: "r", plan: { case: fixtureCase, expect: [], actions: [act("selectTab", { name: "Gear" }), act("click", { control: "cmdAddGear" }), act("capture", { name: "gear" })] } };
  const looking = { outcome: "plan" as const, reason: "r", plan: { case: fixtureCase, expect: [], actions: [act("selectTab", { name: "Gear" }), act("capture", { name: "gear" })] } };
  deepStrictEqual(scoreScenario(clicking, item(["cmdAddGear"]), context, [], vocabulary), { valid: true, reached: true });
  deepStrictEqual(scoreScenario(looking, item(["cmdAddGear"]), context, [], vocabulary), { valid: true, reached: false });
  // A gold plan frozen before acting plans were scored acted on nothing.
  deepStrictEqual(scoreScenario(looking, item(), context, [], vocabulary), { valid: true, reached: true });
});

test("yield is compared like the other metrics, and tuning on it needs runs and cycles with --capture", async () => {
  const root = mkdtempSync(join(tmpdir(), "eval-yield-"));
  writeRun(join(root, "runs", "y1"), { jobKind: "scenario", promptVersion: "scenario-v3" }, [true, false, true, true]);
  writeRun(join(root, "runs", "y2"), { jobKind: "scenario", promptVersion: "scenario-v3" }, [true, true, true, true]);
  const comparison = compareRuns(join(root, "runs", "y1"), join(root, "runs", "y2"), "yield", new Date());
  deepStrictEqual([comparison.metric, comparison.pairs, comparison.baselineRate, comparison.candidateRate], ["yield", 4, 0.75, 1]);
  throws(() => compareRuns(join(root, "runs", "y1"), join(root, "runs", "y2"), "rootCause", new Date()),
    (error: Error) => error instanceof SetupError && /scores valid, reached and yield, not rootCause/.test(error.message));
  throws(() => requireCapturedYield("yield", [{ runId: "y1", capture: null }]), (error: Error) => error instanceof SetupError && /needs runs made with --capture/.test(error.message));
  requireCapturedYield("valid", [{ runId: "y1", capture: null }]);
  requireCapturedYield("yield", [{ runId: "y1", capture: { caseFile: "c" } }]);
  const dataset = join(root, "dataset");
  mkdirSync(dataset);
  writeFileSync(join(dataset, "dataset.json"), JSON.stringify({ jobKind: "scenario" }));
  const request = { dataset, metric: "yield" as const, minPass: 0.5, candidates: 1, repeat: 1, maxExposures: 3, maxMeanCostUsd: null };
  throws(() => cycleOptions(request), (error: Error) => error instanceof SetupError && /yield only with --capture/.test(error.message));
  const capture: CaptureSettings = { caseFile: "c", settingsOverlay: null, canonicalCache: null, canonicalCacheSource: "off" };
  deepStrictEqual(cycleOptions({ ...request, capture }).capture, capture);
  equal(cycleOptions({ ...request, metric: "valid" }).capture, null);
  writeFileSync(join(dataset, "dataset.json"), JSON.stringify({ jobKind: "rank" }));
  throws(() => cycleOptions({ ...request, metric: "valid", capture }), (error: Error) => error instanceof SetupError && /is a rank dataset/.test(error.message));
  writeFileSync(join(dataset, "dataset.json"), JSON.stringify({ jobKind: "scenario" }));
  const context = evalContext();
  await rejects(runEvalCommand(["tune", "cycle", "--dataset", dataset, "--metric", "yield", "--min-pass", "0.5"], context),
    (error: Error) => error instanceof SetupError && /yield only with --capture/.test(error.message));
  await rejects(runEvalCommand(["run", "--dataset", dataset, "--live-canonical"], context), (error: Error) => error instanceof SetupError && /--live-canonical is an option of --capture/.test(error.message));
  await rejects(runEvalCommand(["run", "--resume", "er-x", "--capture"], context), (error: Error) => error instanceof SetupError && /--resume takes no --capture/.test(error.message));
});

import { deepStrictEqual, equal, match, ok, rejects, throws } from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { fixtureAgents } from "./agent-fixtures.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import type { ScenarioContext } from "../src/discovery/discovery-context.js";
import { discoveryPaths } from "../src/discovery/discovery-paths.js";
import { partitionOf } from "../src/evals/dataset.js";
import type { PlanAction } from "../src/discovery/job-schemas.js";
import type { VocabularyClass } from "../src/discovery/plan-vocabulary.js";
import { readRegistry, registryPaths } from "../src/discovery/registry.js";
import { certificatePath, certificateFor, certify } from "../src/evals/certificate.js";
import { captureInputsOf, type CaptureInputs } from "../src/evals/capture-conditions.js";
import { comparisonLines, compareRuns } from "../src/evals/comparison.js";
import { freezeDiscoveryDataset, type DiscoveryDatasetItem } from "../src/evals/discovery-dataset.js";
import { scoreScenario } from "../src/evals/discovery-scoring.js";
import { scenarioCaptureHost, type CaptureDesktop } from "../src/evals/eval-capture-host.js";
import { runEvalCommand } from "../src/evals/eval-commands.js";
import { runDependencies } from "../src/evals/eval-context.js";
import { listRecords, type EvalRecord } from "../src/evals/eval-record.js";
import { resumeEvalRun, startEvalRun, type EvalRunDependencies } from "../src/evals/eval-run.js";
import type { CaptureSettings, ScenarioCaptureHost, ScenarioCaptureRequest } from "../src/evals/eval-sample.js";
import { requireCapturedYield } from "../src/evals/metrics.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { SetupError } from "../src/host/setup-error.js";
import { sha256FileSync } from "../src/steps/fingerprint.js";
import { activate } from "../src/tuning/activation.js";
import { candidatesFolder, storeCandidate } from "../src/tuning/candidates.js";
import { cycleOptions } from "../src/tuning/cycle.js";
import { openHoldout, readLedger } from "../src/tuning/holdout.js";
import { baselineThread, candidateSha256, discoveryHarness, FakeAgents, FakeCapture, fingerprints, fixtureCase, formTree, threadOf, type Harness, type Reply } from "./discovery-harness.js";
import { evalContext } from "./eval-fixtures.js";
import { writeRun } from "./eval-threads.js";
import { tuning } from "./tuning-fixtures.js";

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
async function provenThread(threshold: number | null = null): Promise<Harness> {
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => ({ answer: job.kind === "rank" ? rankAnswer : answer(recordedActions) }));
  equal(await harness.run({ targets: 1, threshold }), 0, harness.lines.join("\n"));
  return harness;
}

/** Freezes the thread's scenario records into one item, in the test partition unless said otherwise. */
async function freeze(harness: Harness, name = "yield", options: { testPercent?: number; seed?: string; records?: EvalRecord[]; log?: (line: string) => void } = {}) {
  return freezeDiscoveryDataset({
    name, jobKind: "scenario", seed: options.seed ?? "s", testPercent: options.testPercent ?? 100, reason: null, datasetsFolder: join(harness.out, "datasets"),
    threadFolder: (id) => discoveryPaths(harness.out).thread(id).root, records: options.records ?? await listRecords(harness.store),
    baselineFolder: (id) => join(harness.out, "threads", id, "inventory"), scopeFile: join(harness.root, "parity", "inventory", "scope.json"),
    now: () => new Date("2026-10-03T13:00:00Z"), log: options.log ?? (() => undefined),
  });
}

/** A folder of its own for a fake capture's runs, apart from the discovery thread's. */
function captureOut(): string {
  return mkdtempSync(join(tmpdir(), "eval-capture-"));
}

/** The capture inputs of the harness's discovery threads. */
const measuredInputs = captureInputsOf(fingerprints);

/** A fake desktop capture over the harness's fake capture runner, which sees the inputs `current` gives each time it is asked. */
function captureHost(
  capture: FakeCapture, built: string | undefined = candidateSha256, current: () => CaptureInputs = () => measuredInputs,
): ScenarioCaptureHost & { requests: ScenarioCaptureRequest[] } {
  const requests: ScenarioCaptureRequest[] = [];
  return {
    requests, candidateSha256: () => built, inputs: async () => current(),
    capture: async (request) => {
      request.check(current());
      requests.push(request);
      return capture.run(request.caseFile, request.cases);
    },
  };
}

const captureSettings: CaptureSettings = { settingsOverlay: null, canonicalCache: null, canonicalCacheSource: "off" };

/** A fake capture whose trees show the pages the plans select. */
function pages(options: ConstructorParameters<typeof FakeCapture>[2] = {}): FakeCapture {
  return new FakeCapture(captureOut(), (_, capture) => formTree(capture === "common" ? "Common" : "Skills"), options);
}

/** An evaluation context of the harness's records whose agents answer scenario jobs with the changed plan and whose captures run on `host`. */
function evalCaptureContext(harness: Harness, host: ScenarioCaptureHost) {
  const agents = new FakeAgents(() => ({ answer: answer(changedActions) }));
  return evalContext({ store: harness.store, agents: () => agents, scenarioCapture: host, captureSettings: () => captureSettings });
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
    datasetFolder: folder, partition: "test", repeat: answers.length, name: null, settings: resolveAgentSettings(fixtureAgents), tuning: null, capture: options.capture ?? null,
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

test("a scenario whose capture fails otherwise than its plan is labelled with no yield, one both sides failed alike with 0", async () => {
  const label = async (sides: readonly ("canonical" | "candidate")[]) => {
    const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => ({ answer: job.kind === "rank" ? rankAnswer : answer(recordedActions) }), undefined,
      { capture: { sideFailures: () => Object.fromEntries(sides.map((side) => [side, { index: 1, kind: "not-found" as const }])) } });
    await harness.run({ targets: 1 });
    const scenario = (await listRecords(harness.store)).find((record) => record.jobKind === "scenario")!.labels.discovery!;
    return [scenario.outcome, scenario.yield];
  };
  deepStrictEqual(await label(["candidate"]), ["execution-failed", null]);
  deepStrictEqual(await label(["canonical", "candidate"]), ["failed-plan", 0]);
});

test("the freeze leaves out a baseline rewritten since discovery measured against it, and yields measured otherwise", async () => {
  const harness = await provenThread();
  const [scenario, ...others] = (await listRecords(harness.store)).sort((left) => (left.jobKind === "scenario" ? -1 : 1));
  const label = scenario!.labels.discovery!;
  // A later record of the same context with another plan, measured with another overlay.
  const later: EvalRecord = {
    ...scenario!, recordId: `${scenario!.recordId}-later`, startedUtc: "2027-01-01T00:00:00Z", output: answer(changedActions),
    labels: { ...scenario!.labels, discovery: { ...label, measuredUnder: { ...label.measuredUnder!, inputs: { ...label.measuredUnder!.inputs, overlay: "other" } } } },
  };
  const lines: string[] = [];
  const mixed = await freeze(harness, "mixed", { records: [scenario!, later, ...others], log: (line) => lines.push(line) });
  deepStrictEqual([mixed.dataset.items[0]!.recorded!.length, mixed.dataset.items[0]!.measuredUnder], [1, label.measuredUnder]);
  match(lines.join("\n"), /the yield of record \S+-later is left out: it was measured otherwise/);
  appendFileSync(join(harness.out, "threads", baselineThread, "inventory", "coverage-manifest.json"), "\n");
  const rewritten = await freeze(harness, "rewritten", { log: (line) => lines.push(line) });
  const item = rewritten.dataset.items[0]!;
  deepStrictEqual([item.baseline, item.measuredUnder, item.recorded!.length], [undefined, undefined, 1]);
  match(lines.join("\n"), /is not frozen, as .*coverage-manifest\.json changed since discovery measured against it/);
});

test("a command's captures build the tools again after a failed build, and take turns with their check of the inputs", async () => {
  const events: string[] = [];
  let builds = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const desktop: CaptureDesktop = {
    candidateSha256: () => candidateSha256,
    buildTools: async () => {
      if (++builds === 1) throw new SetupError("a locked file");
    },
    inputs: async () => { events.push("inputs"); return measuredInputs; },
    run: async (_, cases) => {
      events.push(`run ${cases[0]}`);
      if (cases[0] === "first") await held;
      events.push(`end ${cases[0]}`);
      return { status: 0, runFolder: cases[0]! };
    },
  };
  const host = scenarioCaptureHost(captureOut(), desktop);
  await rejects(host.inputs(captureSettings), /a locked file/);
  deepStrictEqual(await host.inputs(captureSettings), measuredInputs);
  equal(builds, 2);
  events.length = 0;
  const request = (name: string): ScenarioCaptureRequest => ({ settings: captureSettings, caseFile: "c", cases: [name], threshold: null, check: () => { events.push(`check ${name}`); } });
  const first = host.capture(request("first"));
  const second = host.capture(request("second"));
  const reading = host.inputs(captureSettings);
  await new Promise((resolve) => setTimeout(resolve, 20));
  deepStrictEqual(events, ["inputs", "check first", "run first"]);
  release();
  await Promise.all([first, second, reading]);
  deepStrictEqual(events, ["inputs", "check first", "run first", "end first", "inputs", "check second", "run second", "end second", "inputs"]);
  // A capture whose check throws does not run, and the next one does.
  await rejects(host.capture({ ...request("refused"), check: () => { throw new SetupError("changed"); } }), /changed/);
  await host.capture(request("third"));
  ok(!events.includes("run refused") && events.includes("run third"));
  equal(builds, 2);
});

test("a frozen scenario item keeps its recorded plan's yield, the acted-on controls of its gold, and its coverage baseline", async () => {
  const harness = await provenThread(0.01);
  const { folder, dataset } = await freeze(harness);
  const item = dataset.items[0]!;
  const entry = readRegistry(registryPaths(harness.root))!.entries[0]!;
  const baselineOf = (file: string) => sha256FileSync(join(harness.out, "threads", baselineThread, "inventory", file));
  deepStrictEqual(item.measuredUnder, {
    baseline: { inventory: baselineOf("source-inventory.json"), manifest: baselineOf("coverage-manifest.json") }, inputs: measuredInputs,
    startupDelaySeconds: 3, settleMilliseconds: 300, threshold: 0.01,
  });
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
  deepStrictEqual(samples.map((sample) => [sample.yield, sample.yieldFrom, sample.capture]), [[recorded, "record", null], [null, null, null], [0, "answer", null], [0, "answer", null]]);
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
  const host = captureHost(pages());
  const runs = join(harness.out, "runs-eval");
  const { samples, summary, lines } = await evalRun(harness, folder, runs, "er-capture", [answer(changedActions), answer(recordedActions)], { capture: captureSettings, host });
  // The changed plan is captured; the unchanged one keeps the record's yield and is not captured again.
  equal(host.requests.length, 1);
  deepStrictEqual(samples.map((sample) => [sample.yield, sample.yieldFrom, sample.capture?.execution ?? null]), [[recorded, "capture", "executed"], [recorded, "record", null]]);
  const { caseFile, threshold } = host.requests[0]!;
  ok(caseFile.startsWith(join(runs, "er-capture", "captures")), caseFile);
  // The capture has the timings and the threshold the item's records were measured with.
  const generated = JSON.parse(readFileSync(caseFile, "utf8"));
  deepStrictEqual([generated.startupDelaySeconds, generated.settleMilliseconds, threshold], [3, 300, dataset.items[0]!.measuredUnder!.threshold]);
  match(lines.join("\n"), /captured in .* \(executed\), yield \d+/);
  deepStrictEqual([summary.metrics.yield.count, summary.metrics.yield.passes], [1, 1]);
  deepStrictEqual(summary.captures, { executed: 1, failedPlan: 0, executionFailed: [] });
  const stored = JSON.parse(readFileSync(join(runs, "er-capture", "run.json"), "utf8"));
  deepStrictEqual(stored.capture, captureSettings);
  ok("certificate" in certificateFor(join(runs, "er-capture"), { metric: "yield", minPass: 0, maxMeanCostUsd: null }, new Date()));
});

test("a captured plan both sides failed the same way yields 0; one the candidate alone failed has no yield", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const tree = (_: string, capture: string) => formTree(capture === "common" ? "Common" : "Skills");
  const runs = join(harness.out, "runs-eval");
  const both = new FakeCapture(captureOut(), tree, { sideFailures: () => ({ canonical: { index: 1, kind: "not-found" }, candidate: { index: 1, kind: "not-found" } }) });
  const plan = await evalRun(harness, folder, runs, "er-failed-plan", [answer(changedActions)], { capture: captureSettings, host: captureHost(both) });
  deepStrictEqual([plan.samples[0].yield, plan.samples[0].yieldFrom, plan.samples[0].capture.execution], [0, "capture", "failed-plan"]);
  deepStrictEqual(plan.summary.captures, { executed: 0, failedPlan: 1, executionFailed: [] });
  const candidate = new FakeCapture(captureOut(), tree, { sideFailures: () => ({ candidate: { index: 1, kind: "timeout" } }) });
  const failed = await evalRun(harness, folder, runs, "er-candidate-failed", [answer(changedActions)], { capture: captureSettings, host: captureHost(candidate) });
  deepStrictEqual([failed.samples[0].yield, failed.samples[0].yieldFrom, failed.samples[0].capture.execution], [null, null, "execution-failed"]);
  match(failed.samples[0].capture.failures.join("\n"), /candidate: 1 .*\(timeout\): timeout on candidate/);
  match(failed.lines.join("\n"), /execution failure: the capture .* is execution-failed, so the sample has no yield: candidate: 1 /);
  deepStrictEqual(failed.summary.captures, { executed: 0, failedPlan: 0, executionFailed: [`${itemOf(folder)}-1`] });
});

test("an execution-failed capture makes run exit 2 and is named by the summary, compare and certify", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const context = evalCaptureContext(harness, captureHost(pages({ sideFailures: () => ({ candidate: { index: 1, kind: "timeout" } }) })));
  equal(await runEvalCommand(["run", "--dataset", folder, "--capture"], context), 2, context.lines.join("\n"));
  const key = `${itemOf(folder)}-1`;
  match(context.lines.join("\n"), new RegExp(`captures: 0 executed, 0 failed-plan, 1 execution-failed \\(execution failures, no yield: ${key}\\)`));
  const runs = join(context.paths.evalsFolder, "runs");
  const [runId] = readdirSync(runs);
  // A resumed run keeps the sample and its failure, and its status.
  equal(await runEvalCommand(["run", "--resume", runId!], context), 2);
  await rejects(runEvalCommand(["certify", "--run", runId!, "--metric", "yield", "--min-pass", "0"], context),
    (error: Error) => error instanceof SetupError && /captures are execution-failed, which --resume does not repeat; start a new run/.test(error.message) && !/with --capture/.test(error.message));
  const comparison = compareRuns(join(runs, runId!), join(runs, runId!), "yield", new Date());
  deepStrictEqual(comparison.captureFailures, { baseline: [key], candidate: [key] });
  match(comparisonLines(comparison).join("\n"), new RegExp(`execution failures \\(capture execution-failed\\): baseline ${key}; candidate ${key}`));
});

test("a tuning cycle with an execution-failed capture ends failed with exit status 2", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness, "development", { testPercent: 0 });
  const context = evalCaptureContext(harness, captureHost(pages({ sideFailures: () => ({ candidate: { index: 1, kind: "timeout" } }) })));
  equal(await runEvalCommand(["tune", "cycle", "--dataset", folder, "--metric", "yield", "--min-pass", "0", "--capture"], context), 2, context.lines.join("\n"));
  const cycles = join(context.paths.evalsFolder, "tuning", "cycles");
  const cycle = JSON.parse(readFileSync(join(cycles, readdirSync(cycles)[0]!, "cycle.json"), "utf8"));
  // No proposal reads the run: the cycle ends at its baseline.
  deepStrictEqual([cycle.outcome, cycle.proposals], ["failed", []]);
  match(cycle.reasons.join("\n"), /eval run \S+ has 1 samples whose capture is execution-failed/);
});

/** A dataset with one scenario item in each partition, from a thread that tried both targets. */
async function splitDataset(): Promise<{ harness: Harness; folder: string }> {
  const harness = await discoveryHarness((job: AgentJob<unknown>): Reply => ({ answer: job.kind === "rank" ? rankAnswer : answer(recordedActions) }));
  equal(await harness.run({ targets: 2 }), 0, harness.lines.join("\n"));
  const [first, second] = rankAnswer.rankings.map((ranking) => ranking.targetId);
  const seed = Array.from({ length: 100 }, (_, index) => `s${index}`).find((value) => partitionOf(value, first!, 50) !== partitionOf(value, second!, 50))!;
  const { folder, dataset } = await freeze(harness, "split", { testPercent: 50, seed });
  deepStrictEqual(dataset.items.map((item) => item.partition).sort(), ["development", "test"]);
  return { harness, folder };
}

/** A plan that shows only what the baseline already had: it yields 0, where the changed plan yields more. */
const nothingNewActions = [act("wait", { milliseconds: 100 }), act("capture", { name: "common" })];

/**
 * An evaluation context in which a tuned prompt answers with the changed plan and the code's prompt with one that proves nothing,
 * a tune job proposes a candidate, and the capture of the given number, counting from 1, is execution-failed.
 */
function tuningContext(harness: Harness, failing: number | null) {
  const agents = new FakeAgents((job: AgentJob<unknown>): Reply => ({
    answer: job.kind === "tune" ? { outcome: "candidate", reason: "r", guidance: ["Select the page."], context: "file" }
      : answer(/^PROMPT_VERSION=\S+\+/.test(job.prompt) ? changedActions : nothingNewActions),
  }));
  const passing = captureHost(pages());
  const broken = captureHost(pages({ sideFailures: () => ({ candidate: { index: 0, kind: "timeout" } }) }));
  let captures = 0;
  const host: ScenarioCaptureHost = { ...passing, capture: (request) => (++captures === failing ? broken : passing).capture(request) };
  return evalContext({ store: harness.store, agents: () => agents, scenarioCapture: host, captureSettings: () => captureSettings });
}

test("a tuning cycle ends failed at whichever of its runs has an execution-failed capture", async () => {
  const { harness, folder } = await splitDataset();
  const args = ["tune", "cycle", "--dataset", folder, "--metric", "yield", "--min-pass", "0", "--candidates", "1", "--capture"];
  // Each run captures once, in the order the cycle makes them.
  const runs = [null, "candidate's development run", "holdout run", "test baseline"] as const;
  for (const [index, name] of runs.entries()) {
    const context = tuningContext(harness, index === 0 ? null : index + 1);
    const status = await runEvalCommand(args, context);
    const cycles = join(context.paths.evalsFolder, "tuning", "cycles");
    const cycle = JSON.parse(readFileSync(join(cycles, readdirSync(cycles)[0]!, "cycle.json"), "utf8"));
    if (name === null) {
      deepStrictEqual([status, cycle.outcome], [0, "activated"], context.lines.join("\n"));
      continue;
    }
    const failed = { 1: cycle.proposals[0]?.run, 2: cycle.holdout?.run, 3: cycle.testBaseline }[index as 1 | 2 | 3];
    deepStrictEqual([status, cycle.outcome, cycle.activation], [2, "failed", null], `${name}: ${context.lines.join("\n")}`);
    ok(cycle.reasons.join("\n").startsWith(`eval run ${failed} has 1 samples whose capture is execution-failed`), `${name}: ${cycle.reasons.join("; ")}`);
  }
});

test("tune holdout exits 2 for an execution-failed capture, and propose and activate refuse such runs whatever the metric", async () => {
  const { harness, folder } = await splitDataset();
  const context = tuningContext(harness, 3);
  const candidate = storeCandidate(candidatesFolder(context.paths.evalsFolder), {
    tuning: tuning(), origin: "added", record: null, fromRun: null, datasetHash: null, rationale: null, createdUtc: "t",
  }).candidate.id;
  const started = () => context.lines.flatMap((line) => /^Eval run (er-\S+): \d+ samples\.$/.exec(line)?.[1] ?? []).at(-1)!;
  const developmentRun = async (configuration: string) => {
    equal(await runEvalCommand(["run", "--dataset", folder, "--partition", "development", "--tuning", configuration, "--capture"], context), 0, context.lines.join("\n"));
    return started();
  };
  const baseline = await developmentRun("none");
  const measured = await developmentRun(candidate);
  // The third capture, the holdout's own, fails: the exposure stands and the command reports the execution failure.
  equal(await runEvalCommand(["tune", "holdout", "--candidate", candidate, "--baseline", baseline, "--run", measured, "--metric", "yield"], context), 2, context.lines.join("\n"));
  const holdoutRun = started();
  equal(readLedger(context.tuningFolder()).exposures.length, 1);
  equal(await runEvalCommand(["run", "--dataset", folder, "--partition", "test", "--tuning", "none", "--capture"], context), 0, context.lines.join("\n"));
  const testBaseline = started();
  equal(await runEvalCommand(["tune", "activate", "--run", holdoutRun, "--baseline", testBaseline, "--metric", "valid", "--min-pass", "0"], context), 1, context.lines.join("\n"));
  ok(context.lines.at(-1)!.includes(`eval run ${holdoutRun} has 1 samples whose capture is execution-failed`), context.lines.at(-1));
  const broken = tuningContext(harness, 1);
  equal(await runEvalCommand(["run", "--dataset", folder, "--partition", "development", "--tuning", "none", "--capture"], broken), 2);
  const failedRun = /^Eval run (er-\S+): \d+ samples\.$/m.exec(broken.lines.join("\n"))![1]!;
  await rejects(runEvalCommand(["tune", "propose", "--run", failedRun, "--metric", "valid"], broken),
    (error: Error) => error instanceof SetupError && /No proposal is made from a run with execution failures/.test(error.message));
});

test("holdout and activation refuse a yield decision on runs with an execution-failed capture", async () => {
  const context = evalContext();
  const runs = join(context.paths.evalsFolder, "runs");
  const configuration = tuning();
  const candidate = storeCandidate(candidatesFolder(context.paths.evalsFolder), {
    tuning: configuration, origin: "added", record: null, fromRun: null, datasetHash: null, rationale: null, createdUtc: "t",
  }).candidate.id;
  /** A development run of the scenario job whose first sample's capture is execution-failed in the baseline. */
  const write = (runId: string, tuned: boolean, failed: boolean, partition: "development" | "test") => {
    writeRun(join(runs, runId), {
      jobKind: "scenario", partition, capture: captureSettings, tuning: tuned ? configuration : null, promptVersion: tuned ? `scenario-v6+${candidate}` : "scenario-v6",
    }, [failed ? null : false, true]);
    if (!failed) return;
    const path = join(runs, runId, "samples", "i0-1.json");
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), capture: { runFolder: "r", execution: "execution-failed", failures: ["candidate: 1"] } }));
  };
  write("base", false, true, "development");
  write("cand", true, false, "development");
  const opened = await openHoldout(
    { ...runDependencies(context), evalsFolder: context.paths.evalsFolder, tuningFolder: context.tuningFolder() },
    { candidate, baselineRun: "base", candidateRun: "cand", metric: "yield", maxExposures: 3 },
  );
  ok("refused" in opened && opened.refused.some((reason) => /eval run base has 1 samples whose capture is execution-failed/.test(reason)), JSON.stringify(opened));
  equal(readLedger(context.tuningFolder()).exposures.length, 0);
  write("test-base", false, true, "test");
  write("test-cand", true, false, "test");
  const activation = activate(
    { evalsFolder: context.paths.evalsFolder, tuningFolder: context.tuningFolder(), certificatesFolder: context.certificatesFolder() },
    { run: "test-cand", baseline: "test-base", thresholds: { metric: "yield", minPass: 0, maxMeanCostUsd: null } }, new Date(),
  );
  ok("refused" in activation && activation.refused.some((reason) => /eval run test-base has 1 samples whose capture is execution-failed/.test(reason)), JSON.stringify(activation));
});

test("run --capture captures only under the inputs the item's yields were measured under, checked before the jobs and before each capture", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const runs = join(harness.out, "runs-eval");
  const fake = pages();
  const otherOverlay = { ...measuredInputs, overlay: "other", environment: "other" };
  await rejects(evalRun(harness, folder, runs, "er-overlay", [answer(changedActions)], { capture: captureSettings, host: captureHost(fake, candidateSha256, () => otherOverlay) }),
    (error: Error) => error instanceof SetupError && /differ from those the yields of 1 dataset items were measured under \(\w+: environment, overlay\)/.test(error.message));
  equal(existsSync(join(runs, "er-overlay")), false);
  // The inputs change after the run's first check: the capture does not run.
  let readings = 0;
  const changing = captureHost(fake, candidateSha256, () => (readings++ === 0 ? measuredInputs : { ...measuredInputs, captureTools: "rebuilt" }));
  await rejects(evalRun(harness, folder, runs, "er-changed", [answer(changedActions)], { capture: captureSettings, host: changing }),
    (error: Error) => error instanceof SetupError && /\w+: captureTools\)/.test(error.message));
  equal(fake.calls.length, 0);
  // A resumed run checks them again before it starts, and captures once they are the measured ones.
  const resume = (host: ScenarioCaptureHost) => resumeEvalRun(
    { ...dependencies(harness, runs, "er-changed", host), agents: () => new FakeAgents(() => ({ answer: answer(changedActions) })) }, "er-changed");
  await rejects(resume(captureHost(fake, candidateSha256, () => otherOverlay)), (error: Error) => error instanceof SetupError && /environment, overlay\)/.test(error.message));
  equal(fake.calls.length, 0);
  const { summary } = await resume(captureHost(fake));
  deepStrictEqual([fake.calls.length, summary.captures.executed], [1, 1]);
  // With no sample left to run, a resume concludes the run whatever the inputs are now.
  equal((await resume(captureHost(fake, "d".repeat(64), () => otherOverlay))).summary.captures.executed, 1);
  equal(fake.calls.length, 1);
});

test("run --capture refuses another candidate than the sealed one, a dataset without baselines and a run without the desktop capture", async () => {
  const harness = await provenThread();
  const { folder } = await freeze(harness);
  const runs = join(harness.out, "runs-eval");
  const fake = new FakeCapture(captureOut(), (_, capture) => formTree(capture === "common" ? "Common" : "Skills"));
  await rejects(evalRun(harness, folder, runs, "er-other", [answer(changedActions)], { capture: captureSettings, host: captureHost(fake, "d".repeat(64)) }),
    (error: Error) => error instanceof SetupError && /is not the one 1 dataset items were sealed for/.test(error.message));
  // Checked before any job: the refused run started none.
  equal(existsSync(join(runs, "er-other")), false);
  await rejects(evalRun(harness, folder, runs, "er-no-host", [answer(changedActions)], { capture: captureSettings }),
    (error: Error) => error instanceof SetupError && /needs the desktop capture/.test(error.message));
  const bare = await provenThread();
  const { folder: withoutBaseline } = await freezeDiscoveryDataset({
    name: "bare", jobKind: "scenario", seed: "s", testPercent: 100, reason: null, datasetsFolder: join(bare.out, "datasets"),
    threadFolder: (id) => discoveryPaths(bare.out).thread(id).root, records: await listRecords(bare.store), baselineFolder: (id) => join(bare.out, "missing", id),
    scopeFile: join(bare.root, "parity", "inventory", "scope.json"), now: () => new Date("2026-10-03T13:00:00Z"), log: () => undefined,
  });
  await rejects(evalRun(bare, withoutBaseline, runs, "er-bare", [answer(changedActions)], { capture: captureSettings, host: captureHost(fake) }),
    (error: Error) => error instanceof SetupError && /coverage baseline frozen with each item/.test(error.message));
  equal(fake.calls.length, 0);
  ok(threadOf(harness.lines).startsWith("disc-"));
});

test("reached needs every control the gold plan acted on, as well as its case and tabs", () => {
  const context = {
    fixtures: [{ case: fixtureCase, mode: "build", form: "frmCreate", file: "Alpha.chum", selectedTabs: [], captures: ["common"] }], tabTexts: { frmCreate: ["Gear"] },
  } as unknown as ScenarioContext;
  const vocabulary: VocabularyClass[] = [{
    name: "frmCreate", scope: "active", tabTexts: ["Gear"], menus: [], hosted: [],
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
  writeRun(join(root, "runs", "y1"), { jobKind: "scenario", promptVersion: "scenario-v6" }, [true, false, true, true]);
  writeRun(join(root, "runs", "y2"), { jobKind: "scenario", promptVersion: "scenario-v6" }, [true, true, true, true]);
  const comparison = compareRuns(join(root, "runs", "y1"), join(root, "runs", "y2"), "yield", new Date());
  deepStrictEqual([comparison.metric, comparison.pairs, comparison.baselineRate, comparison.candidateRate], ["yield", 4, 0.75, 1]);
  throws(() => compareRuns(join(root, "runs", "y1"), join(root, "runs", "y2"), "rootCause", new Date()),
    (error: Error) => error instanceof SetupError && /scores valid, reached and yield, not rootCause/.test(error.message));
  throws(() => requireCapturedYield("yield", [{ runId: "y1", capture: null }]), (error: Error) => error instanceof SetupError && /needs runs made with --capture/.test(error.message));
  requireCapturedYield("valid", [{ runId: "y1", capture: null }]);
  requireCapturedYield("yield", [{ runId: "y1", capture: captureSettings }]);
  const dataset = join(root, "dataset");
  mkdirSync(dataset);
  writeFileSync(join(dataset, "dataset.json"), JSON.stringify({ jobKind: "scenario" }));
  const request = { dataset, metric: "yield" as const, minPass: 0.5, candidates: 1, repeat: 1, maxExposures: 3, maxMeanCostUsd: null };
  throws(() => cycleOptions(request), (error: Error) => error instanceof SetupError && /yield only with --capture/.test(error.message));
  const capture = captureSettings;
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

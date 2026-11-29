import { deepStrictEqual, match, ok, strictEqual, throws } from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { AgentJob } from "../src/agents/agent-job.js";
import type { AttemptsDocument } from "../src/discovery/attempts-document.js";
import { emptyAttempts, feasibleUntried, readAttempts, recordAttempts, selectableRankings, updateAttempts, writeAttempts } from "../src/discovery/attempts.js";
import type { DiscoveryDocument } from "../src/discovery/discovery-document.js";
import type { Plan, Ranking } from "../src/discovery/job-schemas.js";
import { registryPaths } from "../src/discovery/registry.js";
import { getRecord } from "../src/evals/eval-record.js";
import { SetupError } from "../src/host/setup-error.js";
import { discoveryHarness, discoveryRepository, fixtureCase, formTree, threadOf, type Reply } from "./discovery-harness.js";
import { scratch } from "./inventory-fixtures.js";

const skills = "frmCreate/tabSkills";
const selection = "frmCreate.tabCharacterTabs#selection";
const source = "a".repeat(64);
const act = (type: string, fields: Record<string, unknown> = {}) => ({ type, name: null, label: null, milliseconds: null, optional: null, control: null, value: null, item: null, button: null, ...fields });
const plan: Plan = {
  case: fixtureCase, expect: [],
  actions: [act("capture", { name: "common" }), act("selectTab", { name: "Skills" }), act("waitFor", { label: "Karma" }), act("capture", { name: "skills" })] as Plan["actions"],
};
const rankAnswer = (selectionFeasibility = "uncertain") => ({
  rankings: [
    { targetId: skills, score: 0.9, feasibility: "feasible", case: fixtureCase, reason: "Selecting the Skills tab shows it." },
    { targetId: selection, score: 0.5, feasibility: selectionFeasibility, case: null, reason: "Two captures around a tab change." },
  ],
});

function replies(scenario: Reply = { answer: { outcome: "plan", reason: "Select Skills.", plan } }, rank: Reply = { answer: rankAnswer() }) {
  return (job: AgentJob<unknown>): Reply => (job.kind === "rank" ? rank : scenario);
}

function documentOf(out: string, lines: readonly string[]): DiscoveryDocument {
  return JSON.parse(readFileSync(join(out, "out", "discovery", "threads", threadOf(lines), "discovery.json"), "utf8")) as DiscoveryDocument;
}

/** The attempts file of a harness repository, by target: each attempt's outcome and thread. */
function attemptsOf(root: string): Record<string, [string, string][]> {
  const sources = Object.values(readAttempts(registryPaths(root).attempts).sources);
  strictEqual(sources.length, 1);
  return Object.fromEntries(Object.entries(sources[0]!).map(([target, attempts]) => [target, attempts.map((attempt) => [attempt.outcome, attempt.thread] as [string, string])]));
}

/** Trees that never show the Skills page, so a plan that selects it runs and proves nothing. */
const commonOnly = () => formTree("Common");
const onSkills = (name: string) => name.includes("@frmcreate-tabskills-");

test("both sides failing the same action the same way is a failed plan: its attempt is recorded and the exit status is unchanged", async () => {
  const harness = await discoveryHarness(replies(), undefined, {
    capture: { sideFailures: (name) => (onSkills(name) ? { canonical: { index: 1, kind: "no-change" }, candidate: { index: 1, kind: "no-change" } } : undefined) },
  });
  strictEqual(await harness.run({ targets: 1 }), 0, harness.lines.join("\n"));
  const document = documentOf(harness.out, harness.lines);
  const [scenario] = document.scenarios;
  deepStrictEqual([scenario!.outcome, scenario!.execution, scenario!.failedAction, scenario!.visual, scenario!.admission], [
    "failed-plan", "failed-plan", { index: 1, action: "selectTab:Skills", kind: "no-change" }, { outcome: "clear", differing: [] }, "not-admitted",
  ]);
  deepStrictEqual([document.run!.status, document.run!.coverageValid], [2, false]);
  deepStrictEqual((await getRecord(harness.store, "scenario", scenario!.record!)).labels.discovery?.outcome, "failed-plan");
  deepStrictEqual((await getRecord(harness.store, "rank", document.rank.record!)).labels.discovery?.outcome, "untested");
  deepStrictEqual(attemptsOf(harness.root), { [skills]: [["failed-plan", threadOf(harness.lines)]] });
  strictEqual(existsSync(registryPaths(harness.root).registry), false);
  ok(harness.lines.some((line) => line.includes("execution failed-plan; both sides failed action 1 selectTab:Skills (no-change)")), harness.lines.join("\n"));
});

test("a failed plan reports the difference of a capture before its failed action, without admitting it or changing the exit status", async () => {
  const failing = { sideFailures: (name: string) => (onSkills(name) ? { canonical: { index: 1, kind: "no-change" as const }, candidate: { index: 1, kind: "no-change" as const } } : undefined) };
  // The fake marks the rows it is told: a first thread names the generated case.
  const probe = await discoveryHarness(replies(), undefined, { capture: failing });
  await probe.run({ targets: 1 });
  const caseName = documentOf(probe.out, probe.lines).scenarios[0]!.case!;
  const harness = await discoveryHarness(replies(), undefined, { capture: { ...failing, differing: [`${caseName}/common`] } });
  strictEqual(await harness.run({ targets: 1 }), 0, harness.lines.join("\n"));
  const document = documentOf(harness.out, harness.lines);
  const [scenario] = document.scenarios;
  deepStrictEqual([scenario!.execution, scenario!.visual, scenario!.admission], ["failed-plan", { outcome: "finding", differing: ["common"] }, "not-admitted"]);
  deepStrictEqual(document.run!.rows, { passed: 0, failed: 1 });
  strictEqual((await getRecord(harness.store, "scenario", scenario!.record!)).labels.discovery?.differing, null);
  ok(harness.lines.some((line) => line.includes("execution failed-plan; both sides failed action 1 selectTab:Skills (no-change); visual finding (common)")), harness.lines.join("\n"));
});

test("a scenario admitted for its difference alone is an admitted attempt and covers no target", async () => {
  // The fake marks the rows it is told: a first thread names the generated case.
  const probe = await discoveryHarness(replies(), commonOnly);
  await probe.run({ targets: 1 });
  const caseName = documentOf(probe.out, probe.lines).scenarios[0]!.case!;
  const harness = await discoveryHarness(replies(), commonOnly, { capture: { differing: [`${caseName}/skills`] } });
  strictEqual(await harness.run({ targets: 1 }), 1, harness.lines.join("\n"));
  const document = documentOf(harness.out, harness.lines);
  deepStrictEqual([document.scenarios[0]!.outcome, document.scenarios[0]!.admission], ["not-proven", "admitted"]);
  deepStrictEqual(attemptsOf(harness.root), { [skills]: [["admitted", threadOf(harness.lines)]] });
  deepStrictEqual([document.attempts!.tried, document.coverage.coveredTargets], [[skills], []]);
});

test("a failure of the candidate alone stays an execution failure with exit status 2, also beside a failed plan", async () => {
  const candidateOnly = await discoveryHarness(replies(), undefined, { capture: { sideFailures: (name) => (onSkills(name) ? { candidate: { index: 1, kind: "no-change" } } : undefined) } });
  strictEqual(await candidateOnly.run({ targets: 1 }), 2, candidateOnly.lines.join("\n"));
  const alone = documentOf(candidateOnly.out, candidateOnly.lines).scenarios[0]!;
  deepStrictEqual([alone.outcome, alone.execution, alone.failedAction], ["execution-failed", "execution-failed", null]);
  deepStrictEqual(attemptsOf(candidateOnly.root), { [skills]: [["execution-failed", threadOf(candidateOnly.lines)]] });

  const otherKind = await discoveryHarness(replies(), undefined, {
    capture: { sideFailures: (name) => (onSkills(name) ? { canonical: { index: 1, kind: "no-change" }, candidate: { index: 1, kind: "timeout" } } : undefined) },
  });
  strictEqual(await otherKind.run({ targets: 1 }), 2);
  strictEqual(documentOf(otherKind.out, otherKind.lines).scenarios[0]!.execution, "execution-failed");

  const both = { index: 1, kind: "no-change" as const };
  const mixed = await discoveryHarness(replies(), undefined, {
    capture: { sideFailures: (name) => (onSkills(name) ? { canonical: both, candidate: both } : { candidate: both }) },
  });
  strictEqual(await mixed.run({ targets: 2 }), 2, mixed.lines.join("\n"));
  deepStrictEqual(documentOf(mixed.out, mixed.lines).scenarios.map((item) => [item.targetId, item.execution]), [[skills, "failed-plan"], [selection, "execution-failed"]]);
});

test("attempts are written when nothing is admitted, and a second discovery on the source selects the untried target first", async () => {
  const repository = await discoveryRepository();
  const first = await discoveryHarness(replies(), commonOnly, { repository });
  strictEqual(await first.run({ targets: 1 }), 0, first.lines.join("\n"));
  const firstDocument = documentOf(first.out, first.lines);
  deepStrictEqual([firstDocument.scenarios[0]!.outcome, firstDocument.scenarios[0]!.admission, firstDocument.registry.admitted], ["not-proven", "not-admitted", []]);
  deepStrictEqual([existsSync(registryPaths(repository.root).registry), existsSync(registryPaths(repository.root).caseFile)], [false, false]);
  deepStrictEqual(attemptsOf(repository.root), { [skills]: [["no-new-proof", threadOf(first.lines)]] });
  deepStrictEqual(firstDocument.attempts, { path: registryPaths(repository.root).attempts, feasibleUntried: [selection], tried: [skills], infeasible: [] });

  // Its own folder for threads and runs, the same repository and baseline.
  const second = await discoveryHarness(replies(), commonOnly, { repository: { ...repository, out: mkdtempSync(join(tmpdir(), "discovery-out-")) } });
  strictEqual(await second.run({ targets: 1 }), 0, second.lines.join("\n"));
  const secondDocument = documentOf(second.out, second.lines);
  // The rank scores the tried target higher, yet the untried one is selected; both jobs saw the attempt.
  deepStrictEqual(secondDocument.targets.selected, [selection]);
  match(second.agents.calls[0]!.prompt, /"attempts": \{\s+"frmCreate\.tabCharacterTabs#selection": \[\],\s+"frmCreate\/tabSkills": \[\s+\{\s+"outcome": "no-new-proof"/);
  deepStrictEqual(attemptsOf(repository.root), { [selection]: [["no-new-proof", threadOf(second.lines)]], [skills]: [["no-new-proof", threadOf(first.lines)]] });
  deepStrictEqual([secondDocument.attempts!.feasibleUntried, secondDocument.attempts!.tried], [[], [selection, skills]]);

  // A register step that runs again replaces the attempts its thread recorded.
  const state = (await second.graph.getState({ configurable: { thread_id: threadOf(second.lines) } })).values as Parameters<typeof second.scenarioRun.register>[0];
  await second.scenarioRun.register(state, second.store);
  deepStrictEqual(attemptsOf(repository.root)[selection], [["no-new-proof", threadOf(second.lines)]]);

  // A tried target the rank now calls infeasible counts as infeasible only.
  const third = await discoveryHarness(replies(undefined, { answer: rankAnswer("infeasible") }), commonOnly, { repository: { ...repository, out: mkdtempSync(join(tmpdir(), "discovery-out-")) } });
  strictEqual(await third.run({ targets: 1 }), 0, third.lines.join("\n"));
  const thirdDocument = documentOf(third.out, third.lines);
  deepStrictEqual([thirdDocument.targets.selected, thirdDocument.attempts!.feasibleUntried, thirdDocument.attempts!.tried, thirdDocument.attempts!.infeasible], [[skills], [], [skills], [selection]]);
});

test("abstentions and invalid plans are attempts; an infeasible target is never untried and gets no scenario job", async () => {
  const abstained = await discoveryHarness(replies({ answer: { outcome: "abstain", reason: "Needs a drag.", plan: null } }, { answer: rankAnswer("infeasible") }));
  strictEqual(await abstained.run({ targets: 2 }), 0, abstained.lines.join("\n"));
  const document = documentOf(abstained.out, abstained.lines);
  deepStrictEqual(document.targets.selected, [skills]);
  deepStrictEqual(attemptsOf(abstained.root), { [skills]: [["abstained", threadOf(abstained.lines)]] });
  deepStrictEqual(document.attempts, { path: registryPaths(abstained.root).attempts, feasibleUntried: [], tried: [skills], infeasible: [selection] });
  ok(abstained.lines.some((line) => line.includes("targets 0 feasible untried, 1 tried, 1 infeasible")), abstained.lines.join("\n"));

  const invalid = await discoveryHarness(replies({ answer: { outcome: "plan", reason: "r", plan: { ...plan, actions: plan.actions.map((action) => (action.type === "selectTab" ? { ...action, name: "Skillz" } : action)) } } }));
  strictEqual(await invalid.run({ targets: 1 }), 0);
  deepStrictEqual(attemptsOf(invalid.root), { [skills]: [["invalid-plan", threadOf(invalid.lines)]] });
});

test("a spent budget is no attempt, and the attempts file is written even then", async () => {
  const harness = await discoveryHarness(replies(undefined, { answer: rankAnswer(), durationMs: 120_000 }), undefined, { budgetMinutes: 1 });
  strictEqual(await harness.run({ targets: 1 }), 0);
  deepStrictEqual(readAttempts(registryPaths(harness.root).attempts), emptyAttempts());
  deepStrictEqual(documentOf(harness.out, harness.lines).attempts!.feasibleUntried, [selection, skills]);
});

test("a scenario job that gives no usable answer is an attempt, so the next discovery tries another target first", async () => {
  const repository = await discoveryRepository();
  const first = await discoveryHarness(replies({ failure: { kind: "invalid_output", message: "no plan" } }), commonOnly, { repository });
  strictEqual(await first.run({ targets: 1 }), 2, first.lines.join("\n"));
  deepStrictEqual(documentOf(first.out, first.lines).scenarios.map((item) => [item.targetId, item.status]), [[skills, "failed"]]);
  deepStrictEqual(attemptsOf(repository.root), { [skills]: [["job-failed", threadOf(first.lines)]] });

  const second = await discoveryHarness(replies({ failure: { kind: "refused", message: "declined" } }), commonOnly, { repository: { ...repository, out: mkdtempSync(join(tmpdir(), "discovery-out-")) } });
  strictEqual(await second.run({ targets: 1 }), 2, second.lines.join("\n"));
  const document = documentOf(second.out, second.lines);
  deepStrictEqual([document.targets.selected, document.attempts!.feasibleUntried, document.attempts!.tried], [[selection], [], [selection, skills]]);
  deepStrictEqual(attemptsOf(repository.root)[selection], [["job-failed", threadOf(second.lines)]]);
});

test("a change of the attempts file waits for another discovery's change and keeps its attempts", async () => {
  const paths = registryPaths(scratch());
  mkdirSync(dirname(paths.attemptsLock), { recursive: true });
  const theirs = recordAttempts(emptyAttempts(), source, "disc-other", [{ target: selection, outcome: "abstained" }], "t1");
  // Another process takes the lock, then writes its attempts a while later and releases.
  const script = `
    const { mkdirSync, writeFileSync } = require("node:fs");
    const { dirname } = require("node:path");
    const [driver, lock, attempts, document] = process.argv.slice(1);
    const database = new (require(driver))(lock);
    database.exec("BEGIN EXCLUSIVE");
    process.stdout.write("locked");
    setTimeout(() => {
      mkdirSync(dirname(attempts), { recursive: true });
      writeFileSync(attempts, document);
      database.exec("ROLLBACK");
      database.close();
    }, 2000);
  `;
  const driver = createRequire(import.meta.url).resolve("better-sqlite3");
  const other = spawn(process.execPath, ["-e", script, driver, paths.attemptsLock, paths.attempts, JSON.stringify(theirs)], { stdio: ["ignore", "pipe", "inherit"] });
  const exited = once(other, "exit");
  await once(other.stdout!, "data");
  const mine = (document: AttemptsDocument) => recordAttempts(document, source, "disc-mine", [{ target: skills, outcome: "no-new-proof" }], "t2");
  throws(() => updateAttempts(paths, mine, 0), (error: Error) => error instanceof SetupError && /Another discovery is changing the attempts file/.test(error.message));
  updateAttempts(paths, mine);
  deepStrictEqual((await exited)[0], 0);
  deepStrictEqual(Object.keys(readAttempts(paths.attempts).sources[source]!).sort(), [selection, skills]);
});

test("an attempts file that breaks its schema stops discovery before any job", async () => {
  const repository = await discoveryRepository();
  mkdirSync(dirname(registryPaths(repository.root).attempts), { recursive: true });
  writeFileSync(registryPaths(repository.root).attempts, JSON.stringify({ schemaVersion: 1, sources: { [source]: { [skills]: [{ outcome: "lost", thread: "disc-1", attemptedUtc: "t" }] } } }));
  const harness = await discoveryHarness(replies(), undefined, { repository });
  strictEqual(await harness.run(), 3);
  ok(harness.lines.some((line) => line.includes("attempts file") && line.includes("is invalid")), harness.lines.join("\n"));
  strictEqual(harness.agents.calls.length, 0);
});

const ranking = (targetId: string, score: number, feasibility: Ranking["feasibility"] = "feasible"): Ranking => ({ targetId, score, feasibility, case: null, reason: "r" });
const attempt = (thread: string) => ({ outcome: "no-new-proof" as const, thread, attemptedUtc: "2026-10-03T12:00:00Z" });

test("selection takes untried targets by score, then tried ones by score and fewest attempts, and never an infeasible one", () => {
  const rankings = [ranking("a", 0.9), ranking("b", 0.9), ranking("c", 0.2), ranking("d", 1, "infeasible"), ranking("e", 0.9), ranking("f", 0.5, "uncertain")];
  const attempts = { a: [attempt("disc-1"), attempt("disc-2")], b: [attempt("disc-1")], e: [attempt("disc-2")], d: [] };
  deepStrictEqual(selectableRankings(rankings, attempts).map((item) => item.targetId), ["f", "c", "b", "e", "a"]);
  deepStrictEqual(selectableRankings(rankings).map((item) => item.targetId), ["a", "b", "e", "f", "c"]);
  deepStrictEqual(feasibleUntried(rankings, attempts), ["c", "f"]);
  deepStrictEqual(feasibleUntried([ranking("d", 1, "infeasible")], {}), []);
});

test("a thread's attempts replace its own earlier ones for a source only, and the file is checked when read", () => {
  const other = "b".repeat(64);
  let document = recordAttempts(emptyAttempts(), source, "disc-1", [{ target: skills, outcome: "abstained" }], "t1");
  document = recordAttempts(document, other, "disc-1", [{ target: skills, outcome: "admitted" }], "t1");
  document = recordAttempts(document, source, "disc-2", [{ target: skills, outcome: "failed-plan" }, { target: selection, outcome: "invalid-plan" }], "t2");
  document = recordAttempts(document, source, "disc-2", [{ target: skills, outcome: "no-new-proof" }], "t3");
  deepStrictEqual(document.sources[source], { [skills]: [{ outcome: "abstained", thread: "disc-1", attemptedUtc: "t1" }, { outcome: "no-new-proof", thread: "disc-2", attemptedUtc: "t3" }] });
  deepStrictEqual(document.sources[other], { [skills]: [{ outcome: "admitted", thread: "disc-1", attemptedUtc: "t1" }] });
  deepStrictEqual(recordAttempts(document, other, "disc-1", [], "t4").sources[other], undefined);
  const path = join(scratch(), "parity", "discovery", "attempts.json");
  deepStrictEqual(readAttempts(path), emptyAttempts());
  writeAttempts(path, document);
  deepStrictEqual(readAttempts(path), document);
  writeFileSync(path, "{");
  throws(() => readAttempts(path), (error: Error) => error instanceof SetupError && /cannot be read/.test(error.message));
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, sources: { short: {} } }));
  throws(() => readAttempts(path), (error: Error) => error instanceof SetupError && /is invalid/.test(error.message));
});

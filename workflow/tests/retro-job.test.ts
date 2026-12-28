import { deepStrictEqual, equal, match, ok, rejects } from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { listRecords, noLabels, type EvalRecord } from "../src/evals/eval-record.js";
import { SetupError } from "../src/host/setup-error.js";
import { workflowPaths, type WorkflowPaths } from "../src/paths.js";
import { jobsAfter } from "../src/retro/downstream.js";
import { runRetroCommand, type RetroContext } from "../src/retro/retro-commands.js";
import { maySee } from "../src/retro/look-back.js";
import { newPieces, readRetros } from "../src/retro/retro-history.js";
import { runRetro, type RetroRequest } from "../src/retro/retro-job.js";
import { validateRetro, type Finding, type RetroOutput } from "../src/retro/retro-schemas.js";
import { allFindings } from "../src/retro/look-back.js";
import { runCounts } from "../src/retro/run-counts.js";
import { runLogs } from "../src/retro/run-files.js";
import { rowsToRead, rowTotals, runRows } from "../src/retro/run-table.js";
import { recordAbility, type Ability } from "../src/self/ability-history.js";
import { FakeAgents, type JobCall, type Reply } from "./diagnosis-harness.js";
import { scratch } from "./diagnosis-fixtures.js";
import { evalContext, record } from "./eval-fixtures.js";

const at = (minute: number) => new Date(Date.UTC(2026, 8, 1, 0, minute)).toISOString();

/** A review of the harness's own work `ability-<n>`, one of its developer runs, or another job. */
const job = (id: string, start: number, overrides: Partial<EvalRecord> = {}): EvalRecord =>
  record({
    recordId: `ability-1/${id}`,
    threadId: "ability-1",
    jobKind: "self-review",
    subject: { kind: "self-repair", id: "ability-1" },
    promptVersion: "self-review-v1",
    startedUtc: at(start),
    finishedUtc: at(start + 1),
    output: { verdict: "approve", reason: "fine", objections: [] },
    ...overrides,
  });

const finding = (overrides: Partial<Finding> = {}): Finding => ({
  title: "Reviews repeat an objection",
  problem: "The same objection comes back.",
  runs: [{ run: "r1", why: "It says what r2 says." }],
  extent: "2 of 2 runs, by the reasons in the table",
  exit: "tooling-debt",
  proposal: "Give a review the earlier objections.",
  success: {
    number: "share",
    field: "answer.verdict",
    test: "is",
    value: "approve",
    better: "lower",
    target: 10,
    why: "A review that knows them does not approve.",
    guard: {
      number: "share",
      field: "wentWrong",
      test: "is",
      value: "true",
      better: "lower",
      limit: 20,
      why: "Work that goes wrong is no gain.",
    },
  },
  ...overrides,
});
const found = (...findings: Finding[]): RetroOutput => ({
  outcome: "findings",
  reason: "They repeat.",
  findings,
});
const share = 'share where answer.verdict is "approve"';
const harm = 'no harm: share where wentWrong is "true": 0% when found, limit at most 20%';
const nothing: RetroOutput = { outcome: "nothing", reason: "All is well.", findings: [] };

const request = (records: readonly EvalRecord[], overrides: Partial<RetroRequest> = {}) => ({
  topic: "self-review" as const,
  records,
  model: null,
  before: null,
  sourceFolder: null,
  ...overrides,
});

function writeLog(paths: WorkflowPaths, path: string, text = "{}\n"): string {
  const file = join(paths.repositoryRoot, "out", ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

/** A machine with the code a retro may read. */
function retroHost(agents: FakeAgents) {
  const host = evalContext({ agents: () => agents });
  for (const part of ["workflow", "parity"])
    mkdirSync(join(host.paths.repositoryRoot, part, "src"), { recursive: true });
  return host;
}

/** Records an ability of the harness as its history has it. */
function hasAbility(paths: WorkflowPaths, n: number, end: Partial<Ability>): void {
  recordAbility(join(paths.repositoryRoot, "out", "self"), {
    abilityId: `ability-${n}`,
    loopId: "loop-1",
    thread: "wf-1",
    signature: "s",
    startedUtc: at(0),
    endedUtc: at(50),
    title: "t",
    outcome: "merged",
    reason: null,
    pullRequest: null,
    commit: null,
    ...end,
  });
}

/** Fake agents that keep what the job's folder held, by path. */
function watchedAgents(reply: (call: JobCall, attempt: number) => Reply) {
  const files = new Map<string, string>();
  const agents = new FakeAgents((call, attempt) => {
    const folder = call.workspace.folder;
    for (const path of readdirSync(folder, { recursive: true }) as string[])
      if (path.includes("."))
        files.set(path.replaceAll("\\", "/"), readFileSync(join(folder, path), "utf8"));
    return reply(call, attempt);
  });
  return { files, agents };
}

test("what follows a run is found by thread, subject and time", () => {
  const cluster = (n: number) => ({ kind: "discrepancy-cluster" as const, id: `d-${n}` });
  const of = (id: string, start: number, overrides: Partial<EvalRecord>) =>
    record({ recordId: id, startedUtc: at(start), finishedUtc: at(start + 1), ...overrides });
  const hypothesis = of("h", 0, { subject: cluster(1) });
  const all = [
    hypothesis,
    of("later review", 9, { jobKind: "review", subject: cluster(1) }),
    of("repair", 5, { jobKind: "repair", subject: cluster(1) }),
    of("its challenge", 2, { jobKind: "challenge", subject: cluster(1), challenged: "h" }),
    of("other challenge", 2, { jobKind: "challenge", subject: cluster(1), challenged: "h2" }),
    of("other subject", 5, { jobKind: "repair", subject: cluster(2) }),
    of("other thread", 5, { jobKind: "repair", subject: cluster(1), threadId: "wf-2" }),
    of("eval", 5, { jobKind: "repair", subject: cluster(1), origin: "eval-run" }),
  ];
  const after = jobsAfter(hypothesis, all).map((next) => next.recordId);
  deepStrictEqual(after, ["its challenge", "repair", "later review"]);
  const rank = of("rank", 0, { jobKind: "rank", subject: { kind: "discovery-thread", id: "t" } });
  const target = { kind: "discovery-target" as const, id: "x" };
  const scenario = of("scenario", 3, { jobKind: "scenario", subject: target });
  deepStrictEqual(jobsAfter(rank, [scenario]).length, 1);
});

test("the table counts, shortens and says what went wrong", () => {
  const runs = [
    job("review-1", 0, {
      output: { verdict: "reject", reason: "x".repeat(400), objections: [1, 2] },
    }),
    job("review-2", 5, { result: { status: "timeout", message: "too long" }, output: null }),
    job("review-3", 9, { usage: null }),
  ];
  const rows = runRows(runs, runs, () => null);
  deepStrictEqual(rows.map((row) => row.run), ["r1", "r2", "r3"]);
  equal(rows[0]!.answer["objections"], "2 items");
  equal(String(rows[0]!.answer["reason"]).length, 306);
  deepStrictEqual(rows[0]!.after.map((next) => next.status), ["timeout", "succeeded"]);
  deepStrictEqual(rows.map((row) => row.wentWrong), [false, true, false]);
  const totals = rowTotals(rows);
  deepStrictEqual(
    [totals.runs, totals.wentWrong, totals.costUsd, totals.costUnknown, totals.outcome],
    [3, 1, 0.2, 1, { reject: 1, none: 1, approve: 1 }],
  );
  const lost = runRows(runs, runs, () => ({ outcome: "gave_up", reason: null }));
  ok(lost.every((row) => row.wentWrong));
});

test("half of the runs read in full went wrong, and the costliest come first", () => {
  const tokens = { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 };
  const cost = (costUsd: number) => ({ ...tokens, costUsd });
  const failed = { status: "timeout" as const, message: "late" };
  const runs = [
    job("1", 0, { usage: cost(1), result: failed }),
    job("2", 1, { usage: cost(3), result: failed }),
    job("3", 2, { usage: cost(2), result: failed }),
    job("4", 3, { usage: cost(9) }),
    job("5", 4, { usage: cost(1) }),
  ];
  const read = rowsToRead(runRows(runs, [], () => null), 4).map((row) => row.run);
  deepStrictEqual(read, ["r2", "r3", "r4", "r1"]);
});

test("a run's logs are found where each kind of job writes them", () => {
  const paths = workflowPaths(scratch("workflow-retro-"));
  const fix = [
    writeLog(paths, "workflow/threads/wf-1/repair/logs/d-1-repair-1-fallback.jsonl"),
    writeLog(paths, "workflow/threads/wf-1/repair/logs/d-1-repair-1.jsonl"),
  ];
  writeLog(paths, "workflow/threads/wf-1/repair/logs/d-1-repair-11.jsonl");
  const scenario = writeLog(paths, "discovery/threads/disc-1/logs/a_b-scenario-1.jsonl");
  const self = writeLog(paths, "self/ability-1/logs/self-review-1.jsonl");
  const tune = writeLog(paths, "evals/tuning/logs/run-1-2.jsonl");
  const logsOf = (threadId: string, id: string, jobKind: EvalRecord["jobKind"] = "repair") =>
    runLogs(paths, record({ threadId, recordId: `${threadId}/${id}`, jobKind }));
  deepStrictEqual(logsOf("wf-1", "d-1/repair/1"), fix);
  deepStrictEqual(logsOf("disc-1", "a:b/scenario/1", "scenario"), [scenario]);
  deepStrictEqual(logsOf("ability-1", "self-review/1", "self-review"), [self]);
  deepStrictEqual(logsOf("run-1", "tune/2", "tune"), [tune]);
  deepStrictEqual(logsOf("wf-9", "d-1/repair/1"), []);
});

test("an answer that names unknown runs or an exit the job does not have is refused", () => {
  const row = { answer: { verdict: "approve" }, wentWrong: false };
  const runs = new Map([["r1", row], ["r2", row]]);
  deepStrictEqual(validateRetro(found(finding()), "self-review", runs), []);
  deepStrictEqual(validateRetro(nothing, "self-review", runs), []);
  deepStrictEqual(validateRetro(found(finding({ exit: "tuning" })), "rank", runs), []);
  const errors = (output: RetroOutput) => validateRetro(output, "self-review", runs).join("; ");
  match(errors(found(finding({ exit: "tuning" }))), /only has eval-case, tooling-debt/);
  match(errors(found(finding({ runs: [{ run: "r3", why: "w" }] }))), /names r3, which the table/);
  const twice = [{ run: "r1", why: "w" }, { run: "r1", why: "v" }];
  match(errors(found(finding({ runs: twice }))), /names one twice/);
  match(errors(found()), /there are none/);
  match(errors({ ...nothing, findings: [finding()] }), /but there are findings/);
});

test("a retro gets the runs with their logs and stores its findings and its record", async () => {
  const { success } = finding();
  const minutes = { number: "mean", field: "minutes", test: null, value: null } as const;
  const guard = { ...success.guard, ...minutes, limit: 1.5 };
  const { files, agents } = watchedAgents(() => ({
    answer: found(finding({ success: { ...success, guard } })),
  }));
  const host = retroHost(agents);
  const log = "self/ability-1/logs/self-review-1-fallback.jsonl";
  writeLog(host.paths, log, `${"y".repeat(5000)}\n`);
  hasAbility(host.paths, 1, { outcome: "gave_up", reason: "no way" });
  const records = [
    job("self-review/1", 0),
    job("self-dev/2", 5, { jobKind: "self-dev" }),
    job("self-review/2", 9),
  ];
  const result = await runRetro(host, request(records));
  ok(result.ok, JSON.stringify(result));
  const { retro } = result;
  deepStrictEqual(retro.runs, { r1: "ability-1/self-review/1", r2: "ability-1/self-review/2" });
  deepStrictEqual([retro.trial, retro.lastUtc, retro.open], [false, at(10), []]);
  deepStrictEqual(readRetros(host.paths), [retro]);
  match(files.get("runs.jsonl")!, /"work":\{"outcome":"gave_up","reason":"no way"\}/);
  match(files.get("runs/r1/log-1.jsonl")!, /^y{4000} \[1000 characters cut\]/);
  ok(files.has("runs/r1/after-1-self-dev/record.json"));
  const code = ["workflow", "parity"].map((part) => join(host.paths.harnessRoot, part, "src"));
  deepStrictEqual(agents.calls[0]!.workspace.readOnly, code);
  const [stored] = await listRecords(host.store);
  deepStrictEqual(
    [stored!.jobKind, stored!.subject, stored!.recordId],
    ["retro", { kind: "job-kind", id: "self-review" }, retro.record],
  );
  equal(existsSync(agents.calls[0]!.workspace.folder), false);
});

test("the next retro takes only new runs and those that had not ended", async () => {
  const agents = new FakeAgents(() => ({ answer: nothing }));
  const host = retroHost(agents);
  hasAbility(host.paths, 1, {});
  hasAbility(host.paths, 2, { outcome: "proposed", endedUtc: null });
  const waiting = job("", 1, { recordId: "ability-2/self-review/1", threadId: "ability-2" });
  const old = [waiting, job("self-review/1", 3)];
  const first = await runRetro(host, request(old));
  ok(first.ok);
  deepStrictEqual([Object.values(first.retro.runs), first.retro.open], [
    ["ability-1/self-review/1"],
    ["ability-2/self-review/1"],
  ]);
  await rejects(runRetro(host, request(old)), SetupError);
  hasAbility(host.paths, 2, {});
  const second = await runRetro(host, request([...old, job("self-review/2", 5)]));
  ok(second.ok);
  deepStrictEqual(Object.values(second.retro.runs), [
    "ability-2/self-review/1",
    "ability-1/self-review/2",
  ]);
});

test("later runs show whether a finding's target is reached, and the next retro reads it", async () => {
  let answer = found(finding());
  const { files, agents } = watchedAgents(() => ({ answer }));
  const host = retroHost(agents);
  hasAbility(host.paths, 1, {});
  const records = [job("self-review/1", 0)];
  ok((await runRetro(host, request(records))).ok);
  const stands = () =>
    allFindings({ paths: host.paths, records, now: host.now() })[0]!.findings[0]!.now;
  const review = (number: number, verdict: string) =>
    records.push(
      job(`self-review/${number}`, number, { output: { verdict, reason: "x", objections: [] } }),
    );
  for (const number of [2, 3, 4]) review(number, "approve");
  deepStrictEqual(stands(), { state: "waiting", have: 3, over: 5 });
  for (const number of [5, 6]) review(number, "reject");
  deepStrictEqual(stands(), { state: "not reached", value: 60 });
  for (const number of [7, 8, 9]) review(number, "reject");
  deepStrictEqual(stands(), { state: "reached", value: 0 });
  answer = nothing;
  ok((await runRetro(host, request(records))).ok);
  const [earlier] = JSON.parse(files.get("earlier.json")!);
  deepStrictEqual(earlier.findings[0].now, { state: "reached", value: 0 });
});

test("a trial sees nothing of later and later retros ignore it", async () => {
  const { files, agents } = watchedAgents(() => ({ answer: nothing }));
  const host = retroHost(agents);
  // Its pull request is still open, so its runs do not count for a retro today.
  hasAbility(host.paths, 1, { outcome: "proposed" });
  const records = [job("self-review/1", 0), job("self-review/2", 9)];
  const sourceFolder = scratch("workflow-old-");
  const model = "claude-opus-5-6";
  const trial = request(records, { before: at(5), model, sourceFolder });
  const result = await runRetro(host, trial);
  ok(result.ok, JSON.stringify(result));
  deepStrictEqual([result.retro.trial, Object.keys(result.retro.runs)], [true, ["r1"]]);
  match(files.get("runs.jsonl")!, /"after":\[\],"work":null/);
  ok(agents.calls[0]!.prompt.includes(`is in ${sourceFolder}.`));
  deepStrictEqual(agents.calls[0]!.workspace.readOnly, [sourceFolder]);
  equal((await listRecords(host.store))[0]!.agent.model, model);
  const counts = runCounts(records, () => true, host.now()).find(
    ({ topic }) => topic === "self-review",
  )!;
  equal(newPieces(counts, readRetros(host.paths)).length, 2);
});

test("a retro of a measured job sees nothing of the subjects its tuning is tested on", async () => {
  const { files, agents } = watchedAgents(() => ({ answer: nothing }));
  const host = retroHost(agents);
  const runs = Array.from({ length: 20 }, (_, n) =>
    record({
      recordId: `wf-1/d-${n}/hypothesis/1`,
      subject: { kind: "discrepancy-cluster", id: `d-${n}` },
      finishedUtc: at(n),
    }),
  );
  const hidden = runs.filter((run) => !maySee(run));
  ok(hidden.length > 0 && hidden.length < 20);
  const result = await runRetro(host, request(runs, { topic: "hypothesis" }));
  ok(result.ok, JSON.stringify(result));
  equal(Object.keys(result.retro.runs).length, 20 - hidden.length);
  const given = [...files.values()].join("\n");
  ok(hidden.every((run) => !given.includes(`"${run.subject.id}"`)));
});

test("a usage limit waits and runs the retro again, and other failures end it", async () => {
  const limit = { failure: { kind: "quota_exhausted" as const, message: "limit" } };
  const agents = new FakeAgents((_, attempt) => (attempt === 1 ? limit : { answer: nothing }));
  const host = retroHost(agents);
  ok((await runRetro(host, request([job("self-review/1", 0)]))).ok);
  equal(agents.calls.length, 2);
  const failing = (kind: "refused" | "infra") =>
    retroHost(new FakeAgents(() => ({ failure: { kind, message: "no" } })));
  const refused = failing("refused");
  const result = await runRetro(refused, request([job("self-review/1", 0)]));
  equal(result.ok, false);
  deepStrictEqual(readRetros(refused.paths), []);
  await rejects(runRetro(failing("infra"), request([job("self-review/1", 0)])), SetupError);
});

test("the command prints the findings with their records and checks its options", async () => {
  const lines: string[] = [];
  const agents = new FakeAgents(() => ({ answer: found(finding()) }));
  const host = retroHost(agents);
  const context: RetroContext = {
    records: async () => [job("self-review/1", 0, { labels: noLabels })],
    ends: () => () => true,
    goals: () => () => null,
    openGoals: () => new Set<string>(),
    retros: () => readRetros(host.paths),
    findings: (records) => allFindings({ paths: host.paths, records, now: host.now() }),
    retro: (asked) => runRetro(host, asked),
    settings: () => ({ retro: { default: { after: [1], thenEvery: 1 }, jobs: {}, tasks: {} } }),
    now: host.now,
    log: (line) => lines.push(line),
  };
  equal(await runRetroCommand(["run", "--job", "self-review"], context), 0);
  ok(lines.includes("1. Reviews repeat an objection (tooling-debt)"));
  ok(lines.includes("   ability-1/self-review/1: It says what r2 says."));
  ok(lines.includes(`   Success: ${share}: 100% when found, target at most 10%; ${harm}`), lines.join("\n"));
  lines.length = 0;
  await runRetroCommand(["findings"], context);
  match(lines.join("\n"), /when found, limit at most 20%; waits for later work, 0 of 5$/m);
  equal(lines.at(-1), "  left to a person: its runs worked for no goal");
  lines.length = 0;
  await runRetroCommand(["counts"], context);
  ok(lines.includes("self-review: 1 of 1 runs count; next retro at 2, 1 to go"), lines.join("\n"));
  for (const args of [
    [],
    ["--job", "nothing"],
    ["--job", "rank", "--before", "soon"],
    ["--job", "rank", "--source", "/nowhere"],
  ])
    await rejects(runRetroCommand(["run", ...args], context), SetupError);
});

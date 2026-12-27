import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { BaseStore } from "@langchain/langgraph-checkpoint";
import { EvalRecordSchema, noLabels, putRecord, recordNamespace } from "../src/evals/eval-record.js";
import { GitCommandError, processBranchGit, type BranchGit } from "../src/git/branch-git.js";
import { Worktrees } from "../src/git/worktrees.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { SetupError } from "../src/host/setup-error.js";
import type { RunOptions } from "../src/options/run-options.js";
import type { AttemptDocument } from "../src/repair/attempt-archive.js";
import { attemptLostExecution, mergeRepairs, type ClusterRepair, type RepairUpdate } from "../src/repair/cluster-repair.js";
import { RepairService, type RepairInput } from "../src/repair/repair-service.js";
import { challengeAnswer, diagnosisHarness, FakeAgents, hypothesisAnswer, twoClusters, type JobCall, type Reply } from "./diagnosis-harness.js";
import { FakeRepairHost, patchedReply, repairedSource, type BuildBehaviour, type CheckBehaviour } from "./repair-fixtures.js";
import { record } from "./eval-fixtures.js";
import { fixtureRules, showsRules } from "./review-rules-fixtures.js";

const cluster = "d-0000000000000100";

/** The fixture repository's git and worktrees. */
function gitOf(repository: string, refuseRemoval = false) {
  const plain = processBranchGit(repository);
  const git: BranchGit = refuseRemoval ? (args, options) => {
    if (args[0] === "worktree" && args[1] === "remove") throw new GitCommandError("git worktree remove failed: a process holds the folder", 128, "", "a process holds the folder");
    return plain(args, options);
  } : plain;
  return { git, worktrees: new Worktrees(git, repository) };
}

type Setup = {
  readonly reply?: (call: JobCall, attempt: number) => Reply;
  readonly build?: BuildBehaviour;
  readonly check?: CheckBehaviour;
  readonly deadlineMinutes?: number;
  /** The service's clock; by default the real one. */
  readonly now?: () => Date;
  /** The discrepancies diagnosed; by default the first cluster's only. */
  readonly spots?: typeof twoClusters;
  /** Git refuses to remove any worktree, as it does for one a process holds. */
  readonly refuseWorktreeRemoval?: boolean;
  /** The reviewer's replies; an approval by default. */
  readonly review?: (call: JobCall, attempt: number) => Reply;
  /** The review rounds of the thread's repair settings; none by default. */
  readonly reviewRounds?: number;
};

/** A thread whose diagnosis confirmed one cluster, and a repair service over it with fake agents and a fake host. */
async function diagnosed(setup: Setup = {}) {
  let repairReply = setup.reply ?? patchedReply({ "Chummer/frmCreate.cs": repairedSource });
  const review = setup.review ?? (() => ({ answer: { verdict: "approve", findings: [], summary: "Sound." } }));
  const agents = new FakeAgents((call, attempt) => (call.kind === "repair" ? repairReply(call, attempt) : call.kind === "review" ? review(call, attempt)
    : { answer: call.kind === "hypothesis" ? hypothesisAnswer() : challengeAnswer() }));
  const harness = diagnosisHarness({ spots: setup.spots ?? [twoClusters[0]!], agents });
  equal(await harness.start(), 1);
  const threadId = harness.threadId();
  const state = await harness.state(threadId);
  equal(state.diagnosisCheck?.clusters[cluster]?.outcome, "confirmed");
  const host = new FakeRepairHost(harness.root, setup.build ?? 0, setup.check ?? {});
  const lines: string[] = [];
  const sleeps: number[] = [];
  const threadFolder = (id: string) => join(harness.root, "threads", id);
  const service = new RepairService({
    threadFolder, agents: () => agents, quota: new QuotaWaiter("process-1", async (milliseconds) => {
      sleeps.push(milliseconds);
    }), build: host.build, narrowCheck: host.narrowCheck, reviewRules: () => fixtureRules,
    createScratchFolder, ...gitOf(harness.sourceRepository, setup.refuseWorktreeRemoval === true), now: setup.now ?? (() => new Date()), log: (line) => lines.push(line),
  });
  const repairs = service.prepare(threadId, state.clusters, state.diagnosisCheck);
  const input = (repair: ClusterRepair, overrides: Partial<RepairInput> = {}): RepairInput => ({
    threadId, options: { ...state.options, repair: { deadlineMinutes: setup.deadlineMinutes ?? 60, ...(setup.reviewRounds === undefined ? {} : { reviewRounds: setup.reviewRounds }) } }, repair, diagnosis: state.clusters[repair.clusterId]!,
    check: state.diagnosisCheck!, spentMs: state.agentMilliseconds, ...overrides,
  });
  return {
    harness, agents, host, service, lines, sleeps, repairs, input, threadId, store: harness.store as BaseStore, folder: threadFolder(threadId),
    setReply: (reply: (call: JobCall, attempt: number) => Reply) => {
      repairReply = reply;
    },
  };
}

/** The cluster's repair after an attempt met a usage limit and the wait for it ended. */
function afterWait(repair: ClusterRepair, update: RepairUpdate): ClusterRepair {
  return { ...mergeRepairs({ [cluster]: repair }, { [cluster]: update })[cluster]!, waiting: null };
}

function documentOf(folder: string): AttemptDocument {
  return JSON.parse(readFileSync(join(folder, "attempt.json"), "utf8")) as AttemptDocument;
}

test("prepare starts a repair for each confirmed cluster only", async () => {
  const { service, repairs, harness, threadId } = await diagnosed();
  deepStrictEqual(Object.keys(repairs), [cluster]);
  deepStrictEqual(repairs[cluster], { clusterId: cluster, status: "pending", attempt: null, earlier: [], waiting: null, records: [] });
  const state = await harness.state(threadId);
  const refuted = { ...state.diagnosisCheck!, clusters: { [cluster]: { ...state.diagnosisCheck!.clusters[cluster]!, outcome: "refuted" as const } } };
  deepStrictEqual(service.prepare(threadId, state.clusters, refuted), {});
  deepStrictEqual(service.prepare(threadId, state.clusters, null), {});
});

test("a passed attempt edits only its own worktree, is built and checked narrowly, archived, and its record labelled", async () => {
  const setup = await diagnosed();
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  const recordId = `${setup.threadId}/${cluster}/repair/1`;
  equal(step.update.status, "passed");
  deepStrictEqual(step.update.records, [recordId]);
  equal(step.chargedMs, 1000);
  const attempt = step.update.attempt!;
  deepStrictEqual([attempt.attempt, attempt.recordId, attempt.outcome, attempt.stage, attempt.reason], [1, recordId, "passed", null, null]);
  equal(attempt.folder, join(setup.folder, "repair", cluster, "attempt-1"));
  deepStrictEqual([attempt.check?.status, attempt.check?.coverageValid, attempt.check?.passed, attempt.check?.failed], [0, true, 1, 0]);
  // The job: a worktree of the repository outside the thread's folder, the context copy beside it, read-only.
  const call = setup.agents.calls.find((item) => item.kind === "repair")!;
  ok(!call.workspace.folder.startsWith(setup.harness.root), call.workspace.folder);
  deepStrictEqual([...call.workspace.snapshotFiles].sort(), ["context.json", "evidence"]);
  ok(call.workspace.contextFiles.includes("Chummer") && call.workspace.contextFiles.includes(".git"));
  ok(call.prompt.includes(call.workspace.folder) && call.prompt.includes(call.workspace.readOnly[0]!) && call.prompt.includes(hypothesisAnswer().explanation!.claim));
  // The attempt's branch holds the attempt commit on the thread's source commit; the branch stays after the worktree is gone.
  const git = processBranchGit(setup.harness.sourceRepository);
  const source = git(["rev-parse", `workflow/${setup.threadId}/source`]).trim();
  equal(attempt.branch, `workflow/${setup.threadId}/repair/${cluster}/attempt-1`);
  equal(git(["rev-parse", attempt.branch!]).trim(), attempt.commit);
  equal(git(["rev-parse", `${attempt.commit}^`]).trim(), source);
  equal(git(["show", `${attempt.commit}:Chummer/frmCreate.cs`]), repairedSource);
  ok(git(["log", "-1", "--format=%B", attempt.commit!]).includes(`Repair-Attempt: ${recordId}`));
  ok(!git(["worktree", "list", "--porcelain"]).toLowerCase().includes(call.workspace.folder.replaceAll("\\", "/").toLowerCase()));
  equal(call.images.length, 2);
  // The snapshot is untouched; the build saw the edit, in the attempt's own folders.
  ok(readFileSync(join(setup.folder, "diagnosis", "source", "Chummer", "frmCreate.cs"), "utf8").includes("moved"));
  deepStrictEqual(setup.host.builtSources, [repairedSource]);
  const build = setup.host.builds[0]!;
  equal(build.source, call.workspace.folder);
  ok(!build.output.startsWith(setup.harness.root));
  const check = setup.host.checks[0]!;
  deepStrictEqual([check.cases, check.captures], [["build-alpha"], ["skills"]]);
  equal(check.candidateExecutable, join(build.output, "bin", "ChummerGenSR4.exe"));
  // The workspace is gone; the archive has the answer, the patch, both sides and the build log.
  ok(!existsSync(call.workspace.folder));
  const document = documentOf(attempt.folder);
  deepStrictEqual([document.outcome, document.recordId, document.hypothesisRecord, document.answer?.files], ["passed", recordId, `${setup.threadId}/${cluster}/hypothesis/1`, ["Chummer/frmCreate.cs"]]);
  deepStrictEqual([document.branch, document.commit], [attempt.branch, attempt.commit]);
  deepStrictEqual(document.patch?.files.map((file) => [file.path, file.change, file.added, file.removed]), [["Chummer/frmCreate.cs", "modified", 1, 1]]);
  deepStrictEqual(document.check?.rows.map((row) => [row.case, row.capture, row.passed]), [["build-alpha", "skills", true]]);
  ok(readFileSync(join(attempt.folder, "patch.diff"), "utf8").startsWith("diff --git a/Chummer/frmCreate.cs b/Chummer/frmCreate.cs"));
  equal(readFileSync(join(attempt.folder, "files", "after", "Chummer", "frmCreate.cs"), "utf8"), repairedSource);
  ok(readFileSync(join(attempt.folder, "files", "before", "Chummer", "frmCreate.cs"), "utf8").includes("moved"));
  ok(existsSync(join(attempt.folder, "build.log")));
  const stored = EvalRecordSchema.parse((await setup.store.get(recordNamespace("repair"), recordId))!.value);
  deepStrictEqual([stored.jobKind, stored.origin, stored.subject, stored.promptVersion, stored.result.status], ["repair", "workflow", { kind: "discrepancy-cluster", id: cluster }, "repair-v5", "succeeded"]);
  deepStrictEqual({ ...stored.labels, repair: { ...stored.labels.repair!, labelledUtc: "t" } }, { ...noLabels, repair: { outcome: "passed", stage: null, reason: null, labelledUtc: "t" } });
});

test("each stage rejects an attempt with its reason, and the steps after it do not run", async () => {
  const cases: { setup: Setup; stage: string; reason: RegExp; builds: number; checks: number; status: string }[] = [
    { setup: { reply: () => ({ answer: { outcome: "no_patch", reason: "Nothing in the source explains it.", summary: "none", files: [] } }) }, stage: "model", reason: /no_patch: Nothing in the source/, builds: 0, checks: 0, status: "rejected" },
    { setup: { reply: patchedReply({ "bin/data/skills.xml": "<skills changed/>" }) }, stage: "patch", reason: /bin\/data\/skills\.xml is outside Chummer\//, builds: 0, checks: 0, status: "rejected" },
    { setup: { reply: patchedReply({ "Chummer/frmCreate.cs": repairedSource, "Chummer/untracked.cs": "x" }, { files: ["Chummer/frmCreate.cs"] }) }, stage: "patch", reason: /changed but not listed in the answer: Chummer\/untracked\.cs/, builds: 0, checks: 0, status: "rejected" },
    { setup: { build: 1 }, stage: "build", reason: /does not build/, builds: 1, checks: 0, status: "rejected" },
    { setup: { check: { observed: { "build-alpha/skills": "failed" } } }, stage: "check", reason: /still differs: build-alpha\/skills visual-difference \(0\.01\)/, builds: 1, checks: 4, status: "rejected" },
    { setup: { check: { status: 2 } }, stage: "check", reason: /execution failure: capture status 2, coverage invalid/, builds: 1, checks: 1, status: "rejected" },
    { setup: { reply: patchedReply({ "Chummer/frmCreate.cs": repairedSource }, { files: [] }) }, stage: "model", reason: /invalid_output/, builds: 0, checks: 0, status: "failed" },
    { setup: { reply: () => ({ failure: { kind: "refused", message: "no" } }) }, stage: "model", reason: /refused: no/, builds: 0, checks: 0, status: "failed" },
    { setup: { reply: () => ({ failure: { kind: "timeout", message: "ran longer than 60 minutes" } }) }, stage: "deadline", reason: /timeout: ran longer/, builds: 0, checks: 0, status: "rejected" },
  ];
  for (const item of cases) {
    const setup = await diagnosed(item.setup);
    const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
    const attempt = step.update.attempt!;
    equal(step.update.status, item.status, String(item.reason));
    deepStrictEqual([attempt.outcome, attempt.stage], ["rejected", item.stage], String(item.reason));
    ok(item.reason.test(attempt.reason ?? ""), `${item.reason}: ${attempt.reason}`);
    deepStrictEqual([setup.host.builds.length, setup.host.checks.length], [item.builds, item.checks], String(item.reason));
    const document = documentOf(attempt.folder);
    deepStrictEqual([document.outcome, document.stage, document.reason], ["rejected", attempt.stage, attempt.reason]);
    equal(existsSync(join(attempt.folder, "build.log")), item.builds > 0);
    const stored = EvalRecordSchema.parse((await setup.store.get(recordNamespace("repair"), attempt.recordId))!.value);
    deepStrictEqual([stored.labels.repair?.outcome, stored.labels.repair?.stage], ["rejected", item.stage]);
    if (item.stage === "check") equal(attempt.check?.status, item.setup.check?.status ?? 1);
  }
});

test("a difference that one live retake does not show lets the attempt pass, and a retake with execution failures shows nothing", async () => {
  const failed = { "build-alpha/skills": "failed" as const };
  const setup = await diagnosed({ check: { observed: failed, retake: (n) => (n === 1 ? { observed: {}, status: 2 } : { observed: {} }) } });
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  equal(step.update.status, "passed");
  const attempt = step.update.attempt!;
  deepStrictEqual(setup.host.checks.map((request) => [request.label.replace(/^.* check/, "check"), request.options.canonicalCache === null]).slice(1), [["check retake 1", true], ["check retake 2", true]]);
  deepStrictEqual([attempt.check?.status, attempt.check?.failed, attempt.check?.retakes?.map((retake) => retake.status)], [1, 1, [2, 0]]);
  equal(attemptLostExecution(attempt), false);
  const row = documentOf(attempt.folder).check!.rows.find((item) => !item.passed)!;
  equal(row.clearedBy, attempt.check!.retakes![1]!.runFolder);
});

test("a build still running at the deadline is stopped and rejects the attempt; a stopped run stays a setup error", async () => {
  // The service's clock stands still, so the time the job and the archive take on a busy machine is never counted
  // against the deadline: the build alone runs into it, after its full 180 ms.
  const frozen = new Date("2026-10-01T12:00:00Z");
  const setup = await diagnosed({ build: "hang", deadlineMinutes: 0.003, now: () => frozen });
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  deepStrictEqual([step.update.status, step.update.attempt?.stage], ["rejected", "deadline"]);
  ok(/still running at the deadline/.test(step.update.attempt!.reason!));
  equal(setup.host.checks.length, 0);
  // The model job's time limit is the deadline when that is shorter.
  const again = await diagnosed({ build: "hang" });
  const controller = new AbortController();
  const running = again.service.repair(again.input(again.repairs[cluster]!, { signal: controller.signal }), again.store);
  // The run is stopped once the build is running, however long the job before it took.
  while (again.host.builds.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
  controller.abort();
  await rejects(running, /stopped/);
});

test("the model job's time limit is the smaller of its own and the deadline", async () => {
  let limit = 0;
  const setup = await diagnosed({ deadlineMinutes: 5 });
  const agents = setup.agents;
  const run = agents.run.bind(agents);
  agents.run = async (job) => {
    // The limit is set when the job gets its place, so it is read once the job has run.
    const result = await run(job);
    if (job.kind === "repair") limit = job.choice.timeoutMinutes;
    return result;
  };
  await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  equal(limit, 5);
});

test("a build or check that fails with a setup error ends the run; the record stays without a label and nothing is archived", async () => {
  for (const setup of [await diagnosed({ build: 3 }), await diagnosed({ check: { status: 3 } })]) {
    await rejects(setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store), (error: Error) => /exited with 3/.test(error.message));
    const stored = EvalRecordSchema.parse((await setup.store.get(recordNamespace("repair"), `${setup.threadId}/${cluster}/repair/1`))!.value);
    equal(stored.labels.repair, null);
    ok(!existsSync(join(setup.folder, "repair", cluster, "attempt-1")));
  }
  const infra = await diagnosed({ reply: () => ({ failure: { kind: "infra", message: "spawn claude ENOENT" } }) });
  await rejects(infra.service.repair(infra.input(infra.repairs[cluster]!), infra.store), SetupError);
});

test("a usage limit marks the attempt as waiting without an archive, and the attempt goes on under its number", async () => {
  const setup = await diagnosed({ reply: () => ({ failure: { kind: "quota_exhausted", message: "You've hit your usage limit." } }) });
  const first = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  equal(first.update.waiting?.job, "repair");
  equal(first.update.status, undefined);
  equal(first.chargedMs, 0);
  ok(!existsSync(join(setup.folder, "repair", cluster)) || !existsSync(join(setup.folder, "repair", cluster, "attempt-1")));
  setup.setReply(patchedReply({ "Chummer/frmCreate.cs": repairedSource }));
  const waiting = afterWait(setup.repairs[cluster]!, first.update);
  const second = await setup.service.repair(setup.input(waiting), setup.store);
  equal(second.update.status, "passed");
  deepStrictEqual(second.update.records, [`${setup.threadId}/${cluster}/repair/1/limit/1`, `${setup.threadId}/${cluster}/repair/1`]);
  equal(second.update.parked, null);
  equal(second.update.attempt?.folder, join(setup.folder, "repair", cluster, "attempt-1"));
});

test("an interrupted attempt's stored record is listed and the next attempt gets the next number", async () => {
  const setup = await diagnosed();
  await putRecord(setup.store, record({ recordId: `${setup.threadId}/${cluster}/repair/1`, jobKind: "repair" }));
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  deepStrictEqual(step.update.records, [`${setup.threadId}/${cluster}/repair/1`, `${setup.threadId}/${cluster}/repair/2`]);
  equal(step.update.attempt?.attempt, 2);
});

test("an existing archive of the same attempt is a setup error", async () => {
  const setup = await diagnosed();
  mkdirSync(join(setup.folder, "repair", cluster, "attempt-1"), { recursive: true });
  await rejects(setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store), (error: Error) => error instanceof SetupError && /exists already/.test(error.message));
});

test("a spent run budget starts no repair job", async () => {
  const setup = await diagnosed();
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!, { spentMs: 120 * 60_000 }), setup.store);
  deepStrictEqual(step, { update: { clusterId: cluster, status: "budget_exhausted" }, chargedMs: 0 });
  equal(setup.agents.calls.filter((call) => call.kind === "repair").length, 0);
});

test("a job that changes its context copy or its worktree's git state, or adds to the scratch folder, ends the run as infra before any commit or build", async () => {
  const tamper: { name: string; touch: (context: string, scratch: string) => void; reason: RegExp }[] = [
    { name: "context.json", touch: (context) => writeFileSync(join(context, "context.json"), "{}"), reason: /context copy's files changed/ },
    { name: "evidence image", touch: (context) => writeFileSync(join(context, "evidence", "1-candidate.png"), "not the crop"), reason: /context copy's files changed/ },
    { name: "new context file", touch: (context) => writeFileSync(join(context, "note.txt"), "x"), reason: /context copy gained note\.txt/ },
    { name: "removed context file", touch: (context) => rmSync(join(context, "context.json")), reason: /context copy lost context\.json/ },
    { name: "scratch folder", touch: (_, scratch) => writeFileSync(join(scratch, "stash.cs"), "x"), reason: /scratch folder holds stash\.cs/ },
    // The worktree's git state: its tie to the repository, and the commit its branch is at. Git hides the `.git` file on
    // Windows, so it is written in place.
    { name: ".git file", touch: (_, scratch) => writeFileSync(join(scratch, "source", ".git"), "gitdir: elsewhere\n", { flag: "r+" }), reason: /the worktree's \.git file changed/ },
    { name: "removed .git file", touch: (_, scratch) => rmSync(join(scratch, "source", ".git")), reason: /the worktree's \.git file is gone/ },
    {
      name: "own commit", touch: (_, scratch) => execFileSync("git", ["-C", join(scratch, "source"), "commit", "-q", "--allow-empty", "-m", "by the job"]),
      reason: /the worktree is on workflow\/.+\/attempt-1 at [0-9a-f]{40}, not on workflow\/.+\/attempt-1 at [0-9a-f]{40}/,
    },
  ];
  for (const item of tamper) {
    const edit = patchedReply({ "Chummer/frmCreate.cs": repairedSource });
    const setup = await diagnosed({
      reply: (call) => {
        item.touch(call.workspace.readOnly[0]!, dirname(call.workspace.folder));
        return edit(call);
      },
    });
    await rejects(setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store),
      (error: Error) => error instanceof SetupError && /what only its worktree's files may change/.test(error.message) && item.reason.test(error.message), item.name);
    const stored = EvalRecordSchema.parse((await setup.store.get(recordNamespace("repair"), `${setup.threadId}/${cluster}/repair/1`))!.value);
    deepStrictEqual([stored.result.status, stored.labels.repair], ["infra", null], item.name);
    deepStrictEqual([setup.host.builds.length, setup.host.checks.length], [0, 0], item.name);
    ok(!existsSync(join(setup.folder, "repair", cluster, "attempt-1")), item.name);
    // No attempt commit was made: the branch is where the job left it.
    const git = processBranchGit(setup.harness.sourceRepository);
    const branch = git(["rev-parse", `workflow/${setup.threadId}/repair/${cluster}/attempt-1`]).trim();
    const source = git(["rev-parse", `workflow/${setup.threadId}/source`]).trim();
    equal(item.name === "own commit" ? git(["rev-parse", `${branch}~1`]).trim() : branch, source, item.name);
  }
});

test("a job that changes nothing, or writes only ignored files, makes no attempt commit and is rejected at stage patch", async () => {
  for (const edits of [{}, { "Chummer/obj/generated.cs": "ignored" }]) {
    const setup = await diagnosed({ reply: patchedReply(edits, { files: ["Chummer/frmCreate.cs"] }) });
    const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
    const attempt = step.update.attempt!;
    deepStrictEqual([step.update.status, attempt.stage], ["rejected", "patch"], JSON.stringify(edits));
    ok(/the patch is empty/.test(attempt.reason!), attempt.reason!);
    equal(attempt.commit, null);
    equal(setup.host.builds.length, 0);
    // The attempt's branch stays at the thread's source commit.
    const git = processBranchGit(setup.harness.sourceRepository);
    equal(git(["rev-parse", attempt.branch!]).trim(), git(["rev-parse", `workflow/${setup.threadId}/source`]).trim());
    const document = documentOf(attempt.folder);
    deepStrictEqual([document.commit, document.patch?.files], [null, []]);
    equal(readFileSync(join(attempt.folder, "patch.diff"), "utf8"), "");
  }
});

test("an edit outside Chummer/ and Core/ is committed on the attempt's branch and rejected by the guard", async () => {
  const setup = await diagnosed({ reply: patchedReply({ "bin/data/skills.xml": "<skills changed/>" }) });
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  const attempt = step.update.attempt!;
  equal(attempt.stage, "patch");
  ok(/^bin\/data\/skills\.xml is outside Chummer\//.test(attempt.reason!), attempt.reason!);
  const git = processBranchGit(setup.harness.sourceRepository);
  equal(git(["diff", "--name-only", `${attempt.commit}~1`, attempt.commit!]).trim(), "bin/data/skills.xml");
  deepStrictEqual(documentOf(attempt.folder).patch?.files.map((file) => [file.path, file.change]), [["bin/data/skills.xml", "modified"]]);
});

test("two attempts side by side work in their own worktrees on their own branches", async () => {
  const second = "d-0000000000000400";
  const own: Record<string, string> = { [cluster]: "Chummer/first.cs", [second]: "Chummer/second.cs" };
  const seen: Record<string, string[]> = {};
  const setup = await diagnosed({
    spots: twoClusters,
    reply: (call) => {
      // The other attempt's job has started (both wait before they answer), and may have written its file already.
      seen[call.cluster] = Object.values(own).filter((path) => existsSync(join(call.workspace.folder, path)));
      return patchedReply({ [own[call.cluster]!]: call.cluster })(call);
    },
  });
  deepStrictEqual(Object.keys(setup.repairs).sort(), [cluster, second]);
  const steps = await Promise.all([cluster, second].map((id) => setup.service.repair(setup.input(setup.repairs[id]!), setup.store)));
  ok(setup.agents.peak >= 2, `peak ${setup.agents.peak}`);
  deepStrictEqual(seen, { [cluster]: [], [second]: [] });
  const folders = setup.agents.calls.filter((call) => call.kind === "repair").map((call) => call.workspace.folder);
  equal(new Set(folders).size, 2);
  const git = processBranchGit(setup.harness.sourceRepository);
  const source = git(["rev-parse", `workflow/${setup.threadId}/source`]).trim();
  for (const [index, id] of [cluster, second].entries()) {
    const attempt = steps[index]!.update.attempt!;
    equal(attempt.outcome, "passed", attempt.reason ?? "");
    equal(attempt.branch, `workflow/${setup.threadId}/repair/${id}/attempt-1`);
    equal(git(["rev-parse", `${attempt.commit}~1`]).trim(), source);
    equal(git(["diff", "--name-only", source, attempt.branch!]).trim(), own[id]);
  }
});

test("the attempt's worktree holds the snapshot's uncommitted edits, and the repository's status does not change", async () => {
  const setup = await diagnosed();
  const repository = setup.harness.sourceRepository;
  const git = processBranchGit(repository);
  const before = { head: git(["rev-parse", "HEAD"]), status: git(["status", "--porcelain=v1", "--untracked-files=all"]) };
  const seen: string[] = [];
  setup.setReply((call) => {
    seen.push(readFileSync(join(call.workspace.folder, "Chummer", "frmCreate.cs"), "utf8"), String(existsSync(join(call.workspace.folder, "Chummer", "untracked.cs"))),
      String(existsSync(join(call.workspace.folder, "Chummer", "deleted.cs"))));
    return patchedReply({ "Chummer/frmCreate.cs": repairedSource })(call);
  });
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  equal(step.update.status, "passed");
  deepStrictEqual(seen, ["class frmCreate { int moved; }", "true", "false"]);
  deepStrictEqual({ head: git(["rev-parse", "HEAD"]), status: git(["status", "--porcelain=v1", "--untracked-files=all"]) }, before);
  equal(git(["rev-parse", `workflow/${setup.threadId}/source~1`]), before.head);
});

test("a thread without repair settings is refused", async () => {
  const setup = await diagnosed();
  const input = setup.input(setup.repairs[cluster]!);
  await rejects(setup.service.repair({ ...input, options: { ...input.options, repair: null } }, setup.store), /without repair settings/);
  const { repair: _removed, ...stale } = input.options;
  await rejects(setup.service.repair({ ...input, options: stale as RunOptions }, setup.store), /without repair settings/);
});

test("a worktree git cannot remove and that stays registered ends the run after the attempt is archived, and a failing attempt keeps its own error", async () => {
  const edit = patchedReply({ "Chummer/frmCreate.cs": repairedSource });
  const setup = await diagnosed({
    refuseWorktreeRemoval: true,
    reply: (call) => {
      execFileSync("git", ["-C", call.workspace.folder, "worktree", "lock", call.workspace.folder]);
      return edit(call);
    },
  });
  await rejects(setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store),
    (error: Error) => error instanceof GitCommandError && /a process holds the folder/.test(error.message));
  ok(existsSync(join(setup.folder, "repair", cluster, "attempt-1", "attempt.json")));
  // A job that also tampered with its worktree keeps that error; the leftover worktree is logged beside it.
  const failing = await diagnosed({
    refuseWorktreeRemoval: true,
    reply: (call) => {
      execFileSync("git", ["-C", call.workspace.folder, "worktree", "lock", call.workspace.folder]);
      writeFileSync(join(dirname(call.workspace.folder), "stash.cs"), "x");
      return edit(call);
    },
  });
  await rejects(failing.service.repair(failing.input(failing.repairs[cluster]!), failing.store),
    (error: Error) => error instanceof SetupError && /scratch folder holds stash\.cs/.test(error.message));
  ok(failing.lines.some((line) => /the worktree .* could not be removed \(git worktree remove failed: a process holds the folder\)/.test(line)));
});
test("a patched change is reviewed before its build, revised when the reviewer asks, and each job is recorded", async () => {
  const revised = "class frmCreate { int restored; int reviewed; }";
  let reviews = 0;
  const setup = await diagnosed({
    reviewRounds: 3,
    review: () => (++reviews === 1
      ? { answer: { verdict: "revise", findings: ["Keep the field private."], summary: "Close, one change." } }
      : { answer: { verdict: "approve", findings: [], summary: "Sound." } }),
    reply: (call) => patchedReply({ "Chummer/frmCreate.cs": call.prompt.includes("REVIEW (round 1") ? revised : repairedSource })(call),
  });
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  const recordId = `${setup.threadId}/${cluster}/repair/1`;
  equal(step.update.status, "passed");
  deepStrictEqual(step.update.records, [recordId, `${recordId}/review-1`, `${recordId}/revision-1`, `${recordId}/review-2`]);
  const kinds = setup.agents.calls.filter((call) => call.kind === "repair" || call.kind === "review").map((call) => call.kind);
  deepStrictEqual(kinds, ["repair", "review", "repair", "review"]);
  showsRules(setup.agents.calls, "repair", ["The app rule.", "The app's other rule."]);
  showsRules(setup.agents.calls, "review", ["The app rule."]);
  const firstReview = setup.agents.calls.find((call) => call.kind === "review")!;
  ok(firstReview.prompt.includes("Chummer/frmCreate.cs") && firstReview.prompt.includes("restored"), "the review sees the change as a diff");
  const secondReview = setup.agents.calls.filter((call) => call.kind === "review")[1]!;
  ok(secondReview.prompt.includes("Keep the field private."), "a later round sees the earlier ones");
  deepStrictEqual(setup.host.builtSources, [revised]);
  const stored = EvalRecordSchema.parse((await setup.store.get(recordNamespace("review"), `${recordId}/review-1`))!.value);
  equal(stored.jobKind, "review");
  ok(setup.lines.some((line) => line.includes("review 1 of 3: revise")));
});

const limitMessage = "You've hit your usage limit.";
const limit: Reply = { failure: { kind: "quota_exhausted", message: limitMessage } };

test("a usage limit in the middle of an attempt repeats only the job it stopped, and the attempt ends as it would have", async () => {
  const revised = "class frmCreate { int restored; int reviewed; }";
  /** The attempt of a repair, a review that asks for a revision, the revision and the review that approves; job `stopped` meets the limit. */
  const run = async (stopped: number | null) => {
    let jobs = 0;
    const seen: string[] = [];
    const reply = (name: string, call: JobCall, answer: Reply): Reply => {
      seen.push(name);
      if (jobs++ !== stopped) return answer;
      // A stopped developer leaves half a change, which is not what the attempt goes on from.
      if (call.kind === "repair") patchedReply({ "Chummer/frmCreate.cs": "half", "Chummer/frmHalf.cs": "half" })(call);
      return limit;
    };
    const setup = await diagnosed({
      reviewRounds: 3,
      review: (call) => {
        const isSecond = call.prompt.includes("Keep it private.");
        ok(call.prompt.includes(isSecond ? "reviewed" : "restored") && !call.prompt.includes("half"), "the review sees the finished change");
        return reply(isSecond ? "review 2" : "review 1", call, { answer: isSecond ? { verdict: "approve", findings: [], summary: "Sound." }
          : { verdict: "revise", findings: ["Keep it private."], summary: "One change." } });
      },
      reply: (call) => {
        const isRevision = call.prompt.includes("REVIEW (round 1");
        const file = join(call.workspace.folder, "Chummer", "frmCreate.cs");
        if (isRevision) equal(readFileSync(file, "utf8"), repairedSource);
        ok(!existsSync(join(call.workspace.folder, "Chummer", "frmHalf.cs")));
        const isStopped = jobs === stopped;
        return reply(isRevision ? "revision" : "repair", call, isStopped ? limit : patchedReply({ "Chummer/frmCreate.cs": isRevision ? revised : repairedSource })(call));
      },
    });
    let step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
    let chargedMs = step.chargedMs;
    if (stopped !== null) {
      equal(step.update.waiting?.message, limitMessage);
      deepStrictEqual([setup.host.builds.length, setup.agents.calls.filter((call) => existsSync(call.workspace.folder)).length], [0, 0]);
      // The checkpoint holds it as JSON, and another process may read it.
      const stored = JSON.parse(JSON.stringify(afterWait(setup.repairs[cluster]!, step.update))) as ClusterRepair;
      step = await setup.service.repair(setup.input(stored), setup.store);
      chargedMs += step.chargedMs;
    }
    const { attempt, records } = step.update;
    const git = processBranchGit(setup.harness.sourceRepository);
    const id = `${setup.threadId}/${cluster}/repair/1`;
    const { startedUtc: _started, finishedUtc: _finished, build: _build, ...document } = documentOf(attempt!.folder);
    const text = JSON.stringify([document.answer, document.failure, document.patch, document.outcome, document.agent]);
    const labels = await Promise.all(["", "/revision-1"].map(async (job) => EvalRecordSchema.parse((await setup.store.get(recordNamespace("repair"), id + job))!.value).labels.repair?.outcome));
    return {
      seen, records: records!.map((record) => record.slice(id.length)),
      end: { status: step.update.status, attempt: attempt!.attempt, text, labels, chargedMs, built: setup.host.builtSources, commits: git(["rev-list", "--count", `workflow/${setup.threadId}/source..${attempt!.commit}`]).trim() },
    };
  };
  const order = ["repair", "review 1", "revision", "review 2"];
  const ids = ["", "/review-1", "/revision-1", "/review-2"];
  const whole = await run(null);
  deepStrictEqual([whole.seen, whole.records, whole.end.built, whole.end.chargedMs], [order, ids, [revised], 4000]);
  for (const stopped of order.keys()) {
    const resumed = await run(stopped);
    deepStrictEqual(resumed.seen, [...order.slice(0, stopped + 1), ...order.slice(stopped)], `stopped at ${order[stopped]}`);
    deepStrictEqual(resumed.records, [...ids.slice(0, stopped), `${ids[stopped]}/limit/1`, ...ids.slice(stopped)]);
    deepStrictEqual(resumed.end, whole.end, `stopped at ${order[stopped]}`);
  }
});

test("a run killed after its attempt went on goes on from the wait again, and keeps the record of the job it finished", async () => {
  let reviews = 0;
  const setup = await diagnosed({ reviewRounds: 1, review: () => (reviews++ === 0 ? limit : { answer: { verdict: "approve", findings: [], summary: "Sound." } }), build: "hang" });
  const parked = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  const waiting = afterWait(setup.repairs[cluster]!, parked.update);
  const killed = new AbortController();
  const run = setup.service.repair(setup.input(waiting, { signal: killed.signal }), setup.store);
  while (setup.host.builds.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  killed.abort();
  await rejects(run);
  setup.host.buildBehaviour = 0;
  const step = await setup.service.repair(setup.input(waiting), setup.store);
  const id = `${setup.threadId}/${cluster}/repair/1`;
  deepStrictEqual([step.update.status, step.update.records], ["passed", [id, `${id}/review-1/limit/1`, `${id}/review-1`]]);
  const stored = (await setup.store.search(recordNamespace("review"), { limit: 10 })).map((item) => item.key).sort();
  deepStrictEqual(stored, [`${id}/review-1`, `${id}/review-1/interrupted/1`, `${id}/review-1/limit/1`]);
  equal(setup.agents.calls.filter((call) => call.kind === "repair").length, 1);
});

test("the wait for a usage limit does not use the deadline, and a budget spent meanwhile leaves the finished change to the build", async () => {
  let clock = Date.parse("2026-12-27T10:00:00Z");
  let reviews = 0;
  const minutes = (count: number) => void (clock += count * 60_000);
  const make = () => diagnosed({
    reviewRounds: 1, deadlineMinutes: 60, now: () => new Date(clock),
    reply: (call) => {
      minutes(20);
      return patchedReply({ "Chummer/frmCreate.cs": repairedSource })(call);
    },
    review: () => {
      if (reviews++ > 0) return { answer: { verdict: "approve", findings: [], summary: "Sound." } };
      minutes(30);
      return limit;
    },
  });
  const setup = await make();
  const first = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  // The time of the job that the limit stopped is not used either.
  equal(first.update.parked?.usedMs, 20 * 60_000);
  minutes(300);
  const second = await setup.service.repair(setup.input(afterWait(setup.repairs[cluster]!, first.update)), setup.store);
  deepStrictEqual([second.update.status, reviews], ["passed", 2]);
  const review = setup.agents.calls.filter((call) => call.kind === "review").at(-1)!;
  equal(review.timeoutMinutes, Math.min(40, setup.input(setup.repairs[cluster]!).options.agents.jobs.review.timeoutMinutes));

  reviews = 0;
  const spent = await make();
  const parked = await spent.service.repair(spent.input(spent.repairs[cluster]!), spent.store);
  const ended = await spent.service.repair(spent.input(afterWait(spent.repairs[cluster]!, parked.update), { spentMs: 1e12 }), spent.store);
  deepStrictEqual([ended.update.status, ended.chargedMs, reviews, spent.host.builtSources], ["passed", 0, 1, [repairedSource]]);
});

test("reviews stop after their rounds, and a failed review leaves the change to the build", async () => {
  const always = await diagnosed({ reviewRounds: 2, review: () => ({ answer: { verdict: "revise", findings: ["Again."], summary: "No." } }) });
  const step = await always.service.repair(always.input(always.repairs[cluster]!), always.store);
  equal(step.update.records!.length, 5);
  equal(step.update.status, "passed");
  const failing = await diagnosed({ reviewRounds: 3, review: () => ({ failure: { kind: "invalid_output", message: "bad review" } }) });
  const failed = await failing.service.repair(failing.input(failing.repairs[cluster]!), failing.store);
  equal(failed.update.status, "passed");
  equal(failed.update.records!.length, 2);
});

test("a revision's answer names every file of the change, and a revision that gives up keeps the change", async () => {
  const setup = await diagnosed({
    reviewRounds: 1,
    review: () => ({ answer: { verdict: "revise", findings: ["Also fix the other form."], summary: "One more." } }),
    reply: (call) => (call.prompt.includes("REVIEW (round 1")
      ? patchedReply({ "Chummer/frmOther.cs": "class frmOther { }" })(call)
      : patchedReply({ "Chummer/frmCreate.cs": repairedSource })(call)),
  });
  const step = await setup.service.repair(setup.input(setup.repairs[cluster]!), setup.store);
  equal(step.update.status, "passed", step.update.attempt?.reason ?? "");
  deepStrictEqual([...documentOf(step.update.attempt!.folder).answer!.files].sort(), ["Chummer/frmCreate.cs", "Chummer/frmOther.cs"]);

  const giving = await diagnosed({
    reviewRounds: 1,
    review: () => ({ answer: { verdict: "revise", findings: ["Rewrite it."], summary: "No." } }),
    reply: (call) => (call.prompt.includes("REVIEW (round 1")
      ? { answer: { outcome: "no_patch", reason: "The change is right as it is.", summary: "Kept.", files: [] } }
      : patchedReply({ "Chummer/frmCreate.cs": repairedSource })(call)),
  });
  const kept = await giving.service.repair(giving.input(giving.repairs[cluster]!), giving.store);
  equal(kept.update.status, "passed", kept.update.attempt?.reason ?? "");
  deepStrictEqual(giving.host.builtSources, [repairedSource]);
});

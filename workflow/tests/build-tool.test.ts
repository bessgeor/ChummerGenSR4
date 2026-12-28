import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { InMemoryStore } from "@langchain/langgraph";
import type { AgentJob } from "../src/agents/agent-job.js";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import type { EvalRecord } from "../src/evals/eval-record.js";
import { Worktrees } from "../src/git/worktrees.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { SetupError } from "../src/host/setup-error.js";
import { gitHubHost } from "../src/publication/pull-request-host.js";
import {
  copyEvidence,
  dueTool,
  leftToPerson,
  type DueTool,
  type RetroNow,
} from "../src/retro/due-tool.js";
import { allFindings, type FindingNow } from "../src/retro/look-back.js";
import { writeRetro } from "../src/retro/retro-history.js";
import type { RetroDocument, StoredFinding } from "../src/retro/retro-schemas.js";
import { recordedGoals } from "../src/retro/run-goals.js";
import {
  buildTool,
  toolObjection,
  waitingTool,
  type ToolDependencies,
} from "../src/self/build-tool.js";
import { newPackages, programDiffers } from "../src/self/checkout-update.js";
import { abilityWork } from "../src/self/develop-ability.js";
import { readTools, recordTool, toolsFor, type Tool } from "../src/self/tool-history.js";
import { validateToolPlan, type ToolPlan } from "../src/self/tool-prompts.js";
import type { ToolEvidence } from "../src/self/tool-publication.js";
import { FakeAgents, type Reply } from "./discovery-harness.js";
import { evalContext, record } from "./eval-fixtures.js";
import { standInOpenSpec } from "./openspec-stand-in.js";
import { publishingRepository } from "./publication-fixtures.js";
import { fixtureRules, showsRules } from "./review-rules-fixtures.js";

const judge = "workflow/src/repair/rounds.ts";
const added = "workflow/tests/rounds-told.test.ts";
const now = new Date("2026-09-02T00:00:00.000Z");
const at = (minute: number) => new Date(Date.UTC(2026, 8, 1, 0, minute)).toISOString();

const finding = (overrides: Partial<StoredFinding> = {}): StoredFinding => ({
  title: "Reviews repeat an objection",
  problem: "The same objection comes back.",
  runs: [{ run: "r1", why: "It says so." }],
  extent: "5 of 5 runs",
  exit: "tooling-debt",
  proposal: "Give a review the earlier objections.",
  success: {
    number: "share",
    field: "answer.verdict",
    test: "is",
    value: "revise",
    better: "lower",
    target: 20,
    why: "A told review does not repeat.",
    today: 100,
    over: 5,
  },
  ...overrides,
});

const retro = (findings: StoredFinding[], id = "retro-1"): RetroDocument => ({
  schemaVersion: 3,
  retroId: id,
  topic: "review",
  trial: false,
  endedUtc: at(10),
  record: `${id}/retro/1`,
  lastUtc: at(6),
  open: [],
  runs: { r1: "wf-1/a/review/1" },
  read: ["r1"],
  answer: { outcome: "findings", reason: "They repeat.", findings },
});

const review = (number: number, minute: number, verdict = "revise"): EvalRecord =>
  record({
    recordId: `wf-1/a/review/${number}`,
    threadId: "wf-1",
    jobKind: "review",
    promptVersion: "review-v1",
    startedUtc: at(minute),
    finishedUtc: at(minute + 1),
    output: { verdict, findings: [], summary: "s" },
  });

const tool = (overrides: Partial<Tool> = {}): Tool => ({
  toolId: "tool-0",
  loopId: "loop-1",
  retroId: "retro-1",
  finding: "Reviews repeat an objection",
  goal: "model",
  startedUtc: at(11),
  endedUtc: at(20),
  title: "Tell reviews",
  outcome: "merged",
  reason: null,
  pullRequest: null,
  commit: null,
  ...overrides,
});

const waiting = { state: "waiting", have: 0, over: 5 } as const;
const missed = { state: "not reached", value: 80 } as const;
const stands = (given: Partial<FindingNow> = {}): FindingNow => ({
  ...finding(),
  now: waiting,
  tools: [],
  ...given,
});

test("a tool is due for an open finding about the work of a goal that is still worked on", () => {
  const due = (
    findings: readonly FindingNow[],
    tools: readonly Tool[] = [],
    goals: readonly string[] = ["model"],
  ) => {
    const document = retro([]);
    const retros = [{ retro: document, findings }];
    return dueTool(retros, tools, [review(1, 1)], () => "model", new Set(goals), now);
  };
  equal(due([stands()])?.goal, "model");
  equal(due([stands()], [], ["other"]), null);
  equal(due([stands({ exit: "eval-case" })]), null);
  equal(due([stands({ success: null, now: null })]), null);
  equal(due([stands({ now: { state: "reached", value: 0 } })]), null);
  // The first finding is the most costly one.
  const both = [stands({ title: "First" }), stands({ title: "Second" })];
  equal(due(both)?.finding.title, "First");
  // A merged tool gets its chance; one that did not help is tried once more.
  const tried = (outcome: Tool["outcome"], state: FindingNow["now"], times = 1) =>
    due([stands({ now: state, tools: Array.from({ length: times }, () => tool({ outcome })) })]);
  equal(tried("merged", waiting), null);
  ok(tried("merged", missed) !== null);
  equal(tried("merged", missed, 2), null);
  ok(tried("not_merged", waiting) !== null);
  for (const outcome of ["solved", "out_of_reach", "gave_up"] as const)
    equal(tried(outcome, missed), null, outcome);
  ok(tried("blocked", waiting, 2) !== null);
  // One is under way at a time, and a machine that ends every try gets a rest.
  equal(due([stands()], [tool({ outcome: "proposed" })]), null);
  const blocked = Array.from({ length: 3 }, (_, index) =>
    tool({ toolId: `tool-${index}`, outcome: "blocked", startedUtc: now.toISOString() }),
  );
  equal(due([stands()], blocked), null);
});

test("a joined finding waits for the shared tool and still gets one of its own", () => {
  const joined = { finding: "First", also: [{ retroId: "retro-1", finding: "Second" }] };
  const due = (state: FindingNow["now"], ...tools: Tool[]) => {
    const second = stands({ title: "Second", now: state, tools });
    const retros = [{ retro: retro([]), findings: [second] }];
    return dueTool(retros, [], [review(1, 1)], () => "model", new Set(["model"]), now) !== null;
  };
  equal(due(waiting, tool({ ...joined })), false);
  equal(due(missed, tool({ ...joined })), true);
  equal(due(waiting, tool({ ...joined, outcome: "gave_up" })), true);
  const closed = tool({ ...joined, outcome: "not_merged" });
  equal(due(waiting, closed, closed), true);
  equal(due(waiting, closed, tool({ finding: "Second", outcome: "not_merged" })), false);
  // The work on the first finding is told of the second.
  const findings = [stands({ title: "First" }), stands({ title: "Second" })];
  const retros = [{ retro: retro([]), findings }];
  const found = dueTool(retros, [], [review(1, 1)], () => "model", new Set(["model"]), now);
  deepStrictEqual(found!.others.map((other) => other.finding.title), ["Second"]);
});

test("a finding that no open goal would build for is left to a person", () => {
  const asked = stands();
  const findings = [asked, stands({ exit: "eval-case" }), stands({ tools: [tool()] })];
  const left = (goal: string | null, later: RetroNow[] = []) => {
    const retros = [{ retro: retro([]), findings }, ...later];
    return [...leftToPerson(retros, [review(1, 1)], () => goal, new Set(["model"]))];
  };
  deepStrictEqual(left("model"), []);
  deepStrictEqual(left(null), [[asked, "its runs worked for no goal"]]);
  match(left("old")[0]![1], /the goal old, which is not open/);
  deepStrictEqual(left(null, [{ retro: retro([], "retro-2"), findings: [] }]), []);
});

test("only the last retro of a kind is worked on", () => {
  const retros: RetroNow[] = [
    { retro: retro([]), findings: [stands()] },
    { retro: retro([], "retro-2"), findings: [] },
  ];
  equal(dueTool(retros, [], [review(1, 1)], () => "model", new Set(["model"]), now), null);
});

test("only work after its tool was merged decides on a finding; the tool's cost is the goal's", () => {
  const { paths } = evalContext();
  const selfFolder = join(paths.repositoryRoot, "out", "self");
  mkdirSync(paths.threadFolder("wf-1"), { recursive: true });
  writeFileSync(join(paths.threadFolder("wf-1"), "outcome.json"), JSON.stringify({ goal: null }));
  writeRetro(paths, retro([finding()]));
  const before = [11, 12, 13, 14, 15].map((minute, index) => review(index + 2, minute));
  const after = [30, 31, 32, 33].map((minute, index) => review(index + 10, minute, "approve"));
  const find = (records: readonly EvalRecord[]) =>
    allFindings({ paths, records, now })[0]!.findings[0]!;
  deepStrictEqual(find(before).now, { state: "not reached", value: 100 });
  recordTool(selfFolder, tool());
  deepStrictEqual(find([...before, ...after]).now, { state: "waiting", have: 4, over: 5 });
  const enough = [...before, ...after, review(20, 40, "approve")];
  deepStrictEqual(find(enough).now, { state: "reached", value: 0 });
  equal(find(enough).tools[0]!.title, "Tell reviews");
  const job = record({
    threadId: "tool-0",
    jobKind: "self-dev",
    subject: { kind: "self-repair", id: "tool" },
  });
  equal(recordedGoals(paths)(job), "model");
});

const plan = {
  outcome: "build",
  cause: "The prompt leaves them out.",
  reason: "The code shows it.",
  title: "Tell a review the earlier objections",
  instructions: ["Add them."],
  test: "Looks for them in the prompt.",
  effect: "neutral",
  answers: [] as string[],
};
const due: DueTool = {
  retro: retro([finding()]),
  finding: stands(),
  goal: "model",
  others: [],
};

type Script = {
  readonly plan?: unknown;
  readonly rounds?: readonly Readonly<Record<string, string>>[];
};

function harness(script: Script = {}) {
  const repository = publishingRepository({ [judge]: "old\n" });
  const rounds = script.rounds ?? [{ [judge]: "new\n", [added]: "test\n" }];
  let round = 0;
  const evidence: string[] = [];
  const fake = new FakeAgents((job: AgentJob<unknown>): Reply => {
    if (job.kind === "self-plan") return { answer: script.plan ?? plan };
    if (job.kind === "self-review")
      return { answer: { verdict: "approve", findings: [], summary: "Sound." } };
    const files = rounds[Math.min(round++, rounds.length - 1)]!;
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(job.workspace.folder, path)), { recursive: true });
      writeFileSync(join(job.workspace.folder, path), text);
    }
    return { answer: { outcome: "changed", reason: "As planned.", summary: "Tells them." } };
  });
  const selfFolder = join(repository.folder, "..", "self");
  let clock = now.getTime();
  let ids = 0;
  const { git, folder } = repository;
  const dependencies: ToolDependencies = {
    agents: () => fake,
    worktrees: new Worktrees(git, folder),
    createScratchFolder,
    quota: new QuotaWaiter("process-1", async () => {}),
    now: () => new Date(clock),
    log: (line) => repository.lines.push(line),
    git,
    store: new InMemoryStore(),
    settings: resolveAgentSettings(undefined, {}),
    repositoryRoot: folder,
    selfFolder,
    newToolId: () => `tool-${++ids}`,
    names: ["DESKTOP-1"],
    openSpec: standInOpenSpec,
    node: async () => ({ passed: true, output: "" }),
    check: async () => null,
    reviewRules: () => fixtureRules,
    host: gitHubHost(git, repository.gh),
    programDiffers: (commit) => programDiffers(git, folder, commit),
    newPackages: (commit) => newPackages(git, commit),
    copyEvidence: (_, target) => void evidence.push(target),
    runFiles: () => ({ folders: [] }),
    isLimited: () => false,
    sleep: async (milliseconds) => void (clock += milliseconds),
    stopRequested: () => false,
  };
  const history = () => readTools(selfFolder).map((item) => [item.toolId, item.outcome]);
  return { ...repository, fake, dependencies, history, selfFolder, evidence };
}

test("a finding becomes a reviewed proposal of its goal, which the loop leaves open", async () => {
  const loop = harness();
  const result = await buildTool(loop.dependencies, "loop-1", due);
  const [pull] = loop.pulls;
  deepStrictEqual(loop.history(), [["tool-1", "proposed"]], result.reason);
  equal(loop.pulls.length, 1);
  deepStrictEqual(
    [pull!.branch, pull!.state, pull!.title],
    ["loop-proposal/tool-1", "OPEN", "Loop proposal: Tell a review the earlier objections"],
  );
  for (const text of [
    "a part of the goal `model`",
    "100% when found, target at most 20%",
    "**neutral:",
    added,
  ])
    ok(pull!.body.includes(text), text);
  const branch = "refs/loop-proposal/tool-1";
  match(loop.plain("log", "-1", "--format=%B", branch), /^Change-Origin: evolution$/m);
  const change = "openspec/changes/proposal-tell-a-review-the-earlier-objections-tool-1";
  match(loop.plain("show", `${branch}:${change}/proposal.md`), /Solved when: share where/);
  equal(loop.onDefault(judge), "old");
  const [planned, written, reviewed] = loop.fake.calls;
  deepStrictEqual(
    [planned, written, reviewed].map((call) => call!.kind),
    ["self-plan", "self-dev", "self-review"],
  );
  for (const call of loop.fake.calls) {
    match(call.prompt, /found that it lacks something/);
    ok(!/just stopped with a failure|stopped run/.test(call.prompt), call.kind);
  }
  showsRules(loop.fake.calls, "self-dev", ["The program rule.", "The program's other rule."]);
  showsRules(loop.fake.calls, "self-review", ["The program rule."]);
  equal(loop.evidence.length, 1);
  // The review of it holds up neither the abilities nor the search for one.
  const look = () =>
    abilityWork(
      loop.dependencies.host,
      loop.selfFolder,
      join(loop.folder, "none"),
      "wf-1",
      now,
      () => false,
    );
  equal(look(), null);
  loop.pulls[0] = { ...pull!, state: "MERGED" };
  match(look()!, /was merged or closed/);
});

test("one tool answers the open findings of the same problem, and tells which", async () => {
  const same = stands({ title: "Objections return", problem: "Seen from a whole fix." });
  const apart = stands({ title: "Reviews are slow" });
  const open = retro([finding()], "retro-2");
  const others = [same, apart].map((item) => ({ retro: open, finding: item }));
  const both = { ...due, others };
  const loop = harness({ plan: { ...plan, answers: ["other-1"] } });
  await buildTool(loop.dependencies, "loop-1", both);
  const [stored] = readTools(loop.selfFolder);
  deepStrictEqual(stored!.also, [{ retroId: "retro-2", finding: "Objections return" }]);
  const tools = [stored!];
  equal(toolsFor(tools, "retro-2", "Objections return").length, 1);
  equal(toolsFor(tools, "retro-2", "Reviews are slow").length, 0);
  match(loop.fake.calls[0]!.prompt, /other-findings\.json holds the other open findings/);
  const { body } = loop.pulls[0]!;
  match(body, /answer these findings, too[^]*Seen from a whole fix\./);
  match(body, /Objections return: share where answer\.verdict/);
  ok(!body.includes("Reviews are slow"));
  // A revision has only what was kept with the tool.
  const kept = readFileSync(join(loop.selfFolder, "tool-1", "change.json"), "utf8");
  equal((JSON.parse(kept) as ToolEvidence).finding.also![0]!.title, "Objections return");
});

test("a plan names only other findings that exist, once, and only with a change", () => {
  const errors = (overrides: Partial<ToolPlan>) =>
    validateToolPlan({ ...(plan as ToolPlan), ...overrides }, [], ["other-1"]).join("; ");
  equal(errors({ answers: ["other-1"] }), "");
  match(errors({ answers: ["other-2"] }), /there is no other finding other-2/);
  match(errors({ answers: ["other-1", "other-1"] }), /names a finding twice/);
  match(errors({ answers: ["other-1"], outcome: "stuck", effect: null }), /only "build"/);
});

test("a finding that is solved or out of reach is recorded and builds nothing", async () => {
  for (const outcome of ["solved", "out_of_reach", "stuck"] as const) {
    const loop = harness({ plan: { ...plan, outcome, effect: null } });
    await buildTool(loop.dependencies, "loop-1", due);
    const recorded = outcome === "stuck" ? "gave_up" : outcome;
    deepStrictEqual([loop.history(), loop.pulls.length], [[["tool-1", recorded]], 0]);
  }
});

test("a tool that GitHub kept from being opened is opened later, without new work", async () => {
  const loop = harness();
  const { host } = loop.dependencies;
  const failing = {
    ...host,
    open: () => {
      throw new SetupError("gh pr create failed");
    },
  };
  const first = await buildTool({ ...loop.dependencies, host: failing }, "loop-1", due);
  deepStrictEqual([first.isCutShort, loop.history()], [true, [["tool-1", "waiting"]]]);
  equal(waitingTool(loop.selfFolder)?.toolId, "tool-1");
  await buildTool(loop.dependencies, "loop-1", null);
  deepStrictEqual([loop.history(), loop.fake.calls.length], [[["tool-1", "proposed"]], 3]);
});

/** A member of the repository writes under the loop's pull request. */
const say = ({ pulls }: ReturnType<typeof harness>, body: string) => {
  pulls[0] = { ...pulls[0]!, comments: [{ authorAssociation: "OWNER", body }] };
};
const headOf = (loop: ReturnType<typeof harness>): string => {
  const { host } = loop.dependencies;
  return host.list()[0]!.headCommit;
};
const comment = "A verdict that is wrong stays for good.";

test("an open tool is revised for a reviewer's comment, once, on top of its commit", async () => {
  const good = { [judge]: "new\n", [added]: "test\n" };
  const loop = harness({ rounds: [good, { [judge]: "better\n" }] });
  const { host } = loop.dependencies;
  const objection = () => toolObjection(host, loop.selfFolder, now, () => false);
  await buildTool(loop.dependencies, "loop-1", due);
  const first = headOf(loop);
  equal(objection(), null);
  say(loop, comment);
  match(objection()!.objection.what, /a reviewer's comment/);
  loop.fake.calls.length = 0;
  const result = await buildTool(loop.dependencies, "loop-1", null);
  match(result.reason, /was revised for a reviewer's comment/);
  const [pull] = host.list();
  deepStrictEqual([loop.pulls.length, pull!.state], [1, "OPEN"]);
  equal(loop.plain("rev-parse", `${pull!.headCommit}^`), first);
  equal(loop.plain("show", `${pull!.headCommit}:${judge}`), "better");
  match(loop.plain("log", "-1", "--format=%B", pull!.headCommit), /^Revise: Tell a review/);
  match(pull!.body, /## Revisions by the loop\n\n- For a reviewer's comment\./);
  const record = "openspec/changes/proposal-tell-a-review-the-earlier-objections-tool-1/proposal.md";
  ok(loop.plain("show", `${pull!.headCommit}:${record}`).length > 0);
  // It keeps the plan, and both jobs know what was said.
  const kinds = loop.fake.calls.map((call) => call.kind);
  deepStrictEqual(kinds, ["self-dev", "self-review"]);
  for (const call of loop.fake.calls) {
    ok(call.prompt.includes(comment), call.kind);
    match(call.prompt, /already open as a pull request/);
  }
  match(loop.fake.calls[1]!.prompt, /WHAT CHANGED SINCE[^]*\+better/);
  const [stored] = readTools(loop.selfFolder);
  deepStrictEqual(
    [stored!.outcome, stored!.commit, stored!.revisions!.map((item) => item.outcome)],
    ["proposed", pull!.headCommit, ["pushed"]],
  );
  equal(objection(), null);
});

test("a revision of a tool that takes a test case away goes back to its developer", async () => {
  const cases = (...names: string[]) =>
    names.map((name) => `test("${name}", () => { equal(1, 1); });\n`).join("");
  const loop = harness({
    rounds: [
      { [judge]: "new\n", [added]: cases("one", "two") },
      { [judge]: "better\n", [added]: cases("one") },
      { [added]: cases("one", "two", "three") },
    ],
  });
  await buildTool(loop.dependencies, "loop-1", due);
  say(loop, comment);
  loop.fake.calls.length = 0;
  await buildTool(loop.dependencies, "loop-1", null);
  const kinds = loop.fake.calls.map((call) => call.kind);
  deepStrictEqual(kinds, ["self-dev", "self-dev", "self-review"]);
  match(loop.plain("show", `${headOf(loop)}:${added}`), /three/);
});

test("a revision whose push failed is pushed later, without new work", async () => {
  const good = { [judge]: "new\n", [added]: "test\n" };
  const loop = harness({ rounds: [good, { [judge]: "better\n" }] });
  await buildTool(loop.dependencies, "loop-1", due);
  say(loop, comment);
  const host = {
    ...loop.dependencies.host,
    push: () => {
      throw new SetupError("git push failed");
    },
  };
  const first = await buildTool({ ...loop.dependencies, host }, "loop-1", null);
  match(first.reason, /was not revised, git push failed/);
  equal(first.isCutShort, true);
  const jobs = loop.fake.calls.length;
  await buildTool(loop.dependencies, "loop-1", null);
  equal(loop.fake.calls.length, jobs);
  equal(loop.plain("show", `${headOf(loop)}:${judge}`), "better");
  equal(readTools(loop.selfFolder)[0]!.revisions!.length, 1);
});

test("a revision that changes nothing leaves the tool open and is not repeated", async () => {
  const loop = harness();
  await buildTool(loop.dependencies, "loop-1", due);
  const headCommit = headOf(loop);
  say(loop, comment);
  await buildTool(loop.dependencies, "loop-1", null);
  const [stored] = readTools(loop.selfFolder);
  deepStrictEqual(
    [stored!.outcome, stored!.revisions![0]!.outcome, headOf(loop)],
    ["proposed", "nothing", headCommit],
  );
  equal(toolObjection(loop.dependencies.host, loop.selfFolder, now, () => false), null);
});

test("an interrupted tool does not count as a try", async () => {
  const loop = harness();
  recordTool(loop.selfFolder, tool({ outcome: "running", endedUtc: null }));
  await buildTool(loop.dependencies, "loop-1", due);
  deepStrictEqual(loop.history(), [
    ["tool-0", "blocked"],
    ["tool-1", "proposed"],
  ]);
});

test("a newer program on the default branch is what the tool is made from, and stays out of the checkout", async () => {
  const loop = harness();
  loop.onMain({ [judge]: "theirs\n" });
  const head = loop.plain("rev-parse", "HEAD");
  await buildTool(loop.dependencies, "loop-1", due);
  deepStrictEqual(loop.history(), [["tool-1", "proposed"]]);
  const patch = loop.plain("show", "refs/loop-proposal/tool-1", "--", judge);
  match(patch, /-theirs\n\+new/);
  deepStrictEqual(
    [loop.plain("rev-parse", "HEAD"), readFileSync(join(loop.folder, judge), "utf8")],
    [head, "old\n"],
  );
});

test("packages that are not installed here and edits of the program here stop a tool before it costs anything", async () => {
  const packages = harness();
  packages.onMain({ "package.json": "{}\n" });
  const waits = await buildTool(packages.dependencies, "loop-1", due);
  match(waits.reason, /changes package\.json/);
  deepStrictEqual([waits.awaitsProgram, waits.isCutShort], [true, undefined]);
  const edited = harness();
  edited.onMain({ [judge]: "theirs\n" });
  writeFileSync(join(edited.folder, judge), "mine\n");
  const refused = await buildTool(edited.dependencies, "loop-1", due);
  match(refused.reason, /is not the one it took from/);
  equal(refused.isCutShort, true);
  for (const loop of [packages, edited])
    deepStrictEqual([loop.history(), loop.fake.calls.length], [[], 0]);
});

test("a tool that breaks the rules goes back to its developer", async () => {
  const goal = "workflow/goals/model.json";
  const good = { [judge]: "new\n", [added]: "test\n" };
  const loop = harness({ rounds: [{ ...good, [goal]: "{}\n" }, good] });
  await buildTool(loop.dependencies, "loop-1", due);
  const second = loop.fake.calls.filter((call) => call.kind === "self-dev")[1]!;
  match(second.prompt, /workflow\/goals\/model\.json is out of the loop's reach/);
  deepStrictEqual(loop.history(), [["tool-1", "proposed"]]);
});

test("the jobs a finding names are copied for the work on it", () => {
  const { paths } = evalContext();
  const folder = join(paths.repositoryRoot, "evidence");
  copyEvidence(paths, due, [review(1, 1), review(2, 3)], folder);
  ok(existsSync(join(folder, "r1-1-review")));
  ok(!existsSync(join(folder, "r2-1-review")));
  ok(readFileSync(join(folder, "r1-1-review", "record.json"), "utf8").includes("wf-1/a/review/1"));
});

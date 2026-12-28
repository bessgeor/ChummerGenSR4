import { deepStrictEqual, equal, match, ok, rejects } from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { JobKind } from "../src/agents/agent-job.js";
import { listRecords, noLabels, type EvalRecord } from "../src/evals/eval-record.js";
import { readHarnessSettings, retroNumbers, type HarnessSettings } from "../src/harness-settings.js";
import { SetupError } from "../src/host/setup-error.js";
import { dueRetro } from "../src/retro/due-retro.js";
import { maySee } from "../src/retro/look-back.js";
import { runRetroCommand, type RetroContext } from "../src/retro/retro-commands.js";
import { newPieces, readRetros, retroFolder } from "../src/retro/retro-history.js";
import { runRetro } from "../src/retro/retro-job.js";
import { exitsOf, type RetroOutput } from "../src/retro/retro-schemas.js";
import type { RunEnds } from "../src/retro/run-ends.js";
import type { TaskKind } from "../src/retro/task-kinds.js";
import { taskRows, taskTotals } from "../src/retro/task-table.js";
import { taskCounts } from "../src/retro/tasks.js";
import { FakeAgents } from "./diagnosis-harness.js";
import { evalContext, record } from "./eval-fixtures.js";

const now = new Date("2026-10-02T09:00:00.000Z");
const at = (minute: number) => new Date(Date.UTC(2026, 8, 1, 0, minute)).toISOString();

/** A job of the thread `thread` about `subject` that started at a minute and took one. */
const job = (
  thread: string,
  subject: string,
  jobKind: JobKind,
  minute: number,
  overrides: Partial<EvalRecord> = {},
): EvalRecord =>
  record({
    recordId: `${thread}/${subject}/${jobKind}/${minute}`,
    threadId: thread,
    jobKind,
    subject: { kind: "discrepancy-cluster", id: subject },
    startedUtc: at(minute),
    finishedUtc: at(minute + 1),
    ...overrides,
  });

const countsOf = (kind: TaskKind, records: readonly EvalRecord[], ends: RunEnds = () => true) =>
  taskCounts(records, ends, now).find((counts) => counts.topic === kind)!;
const ids = (tasks: readonly { readonly id: string }[]) => tasks.map((task) => task.id);

/** Subjects of hypotheses that a retro may see, and one that it may not. */
const subjects = Array.from({ length: 60 }, (_, n) => `d-${n}`);
const seen = subjects.filter((id) => maySee(job("wf-1", id, "hypothesis", 0)));
const hidden = subjects.find((id) => !maySee(job("wf-1", id, "hypothesis", 0)))!;
const [first, second] = seen as [string, string];

test("the jobs of a piece of work are one task", () => {
  const records = [
    job("wf-1", "d-1", "review", 5),
    job("wf-1", "d-1", "hypothesis", 0),
    job("wf-1", "d-1", "repair", 3),
    job("wf-1", "d-2", "hypothesis", 1),
    job("wf-2", "d-1", "hypothesis", 9),
    job("wf-3", "d-1", "repair", 9, { origin: "eval-run" }),
    job("disc-wf-1", "target-2", "scenario", 9),
    job("disc-wf-1-ahead", "target-1", "scenario", 7),
    job("ability-1", "a", "self-dev", 2),
    job("ability-1", "b", "self-review", 4),
    job("retro-1", "review", "retro", 2),
  ];
  deepStrictEqual(ids(countsOf("fix", records).counted), ["wf-1/d-2", "wf-1/d-1", "wf-2/d-1"]);
  const [, fix] = countsOf("fix", records).counted;
  deepStrictEqual([fix!.jobs.map((item) => item.jobKind), fix!.finishedUtc], [
    ["hypothesis", "repair", "review"],
    at(6),
  ]);
  const [discovery, ...rest] = countsOf("discovery", records).counted;
  deepStrictEqual([discovery!.id, discovery!.jobs.length, rest], ["disc-wf-1", 2, []]);
  deepStrictEqual(ids(countsOf("harness-change", records).counted), ["ability-1"]);
  equal(countsOf("goal-step", records).all, 0);
});

test("a task counts once it has ended, and not when all its jobs were cut short", () => {
  const cut = { result: { status: "infra" as const, message: "gone" }, output: null };
  const recent = { finishedUtc: "2026-10-02T08:00:00.000Z" };
  const records = [
    job("wf-1", "ended", "repair", 1, recent),
    job("wf-1", "waits", "repair", 2, recent),
    job("wf-1", "unknown", "repair", 3, recent),
    job("wf-1", "old", "repair", 4),
    job("wf-1", "cut", "repair", 5, cut),
    job("wf-1", "cut once", "repair", 6, cut),
    job("wf-1", "cut once", "repair", 7),
  ];
  const known: Record<string, boolean> = { ended: true, waits: false };
  const counts = countsOf("fix", records, (item) => known[item.subject.id] ?? null);
  deepStrictEqual(ids(counts.counted), ["wf-1/old", "wf-1/cut once", "wf-1/ended"]);
  deepStrictEqual(ids(counts.open), ["wf-1/unknown", "wf-1/waits"]);
  deepStrictEqual([counts.all, counts.cutShort], [6, 1]);
  const mixed = countsOf("fix", records.slice(0, 1), () => null);
  equal(mixed.open.length, 1);
});

test("a new prompt does not start the count of tasks again", () => {
  const records = [
    job("wf-1", "d-1", "repair", 1),
    job("wf-1", "d-2", "repair", 2, { promptVersion: "repair-v9" }),
  ];
  equal(countsOf("fix", records).counted.length, 2);
});

test("a row holds the jobs in order, what they cost, and how many are not shown", () => {
  const usage = (costUsd: number) => ({
    usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, costUsd },
  });
  const rejected = {
    ...noLabels,
    repair: { outcome: "rejected", stage: "check", reason: "It differs." },
  } as EvalRecord["labels"];
  const records = [
    job("wf-1", hidden, "hypothesis", 0, usage(5)),
    job("wf-1", hidden, "repair", 2, { ...usage(1), labels: rejected }),
    job("wf-1", hidden, "review", 4, usage(2)),
  ];
  const rows = taskRows(countsOf("fix", records).counted, maySee, () => null);
  const [row] = rows;
  deepStrictEqual(
    row!.jobs.map(({ name, job: kind, wentWrong }) => [name, kind, wentWrong]),
    [["j1", "repair", true], ["j2", "review", false]],
  );
  deepStrictEqual([row!.task, row!.notShown, row!.costUsd, row!.wentWrong], ["t1", 1, 3, true]);
  const totals = taskTotals(rows);
  deepStrictEqual([totals.tasks, totals.jobs, totals.jobsNotShown], [1, 2, 1]);
});

const answer: RetroOutput = {
  outcome: "findings",
  reason: "They repeat.",
  findings: [
    {
      title: "Repairs come twice",
      problem: "The second repair is the first one.",
      runs: [{ run: "t1", why: "Both change one line." }],
      extent: "1 of 2 tasks",
      exit: "tooling-debt",
      proposal: "Compare a repair with the last one.",
      success: {
        number: "mean",
        field: "jobs",
        test: null,
        value: null,
        better: "lower",
        target: 0.5,
        why: "A second repair is one job more.",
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
    },
  ],
};

/** A machine whose agents keep the paths and text of what the retro's folder held. */
function machine(reply: RetroOutput = answer) {
  const files = new Map<string, string>();
  const agents = new FakeAgents((call) => {
    const { folder } = call.workspace;
    for (const path of readdirSync(folder, { recursive: true }) as string[])
      if (path.includes("."))
        files.set(path.replaceAll("\\", "/"), readFileSync(join(folder, path), "utf8"));
    return { answer: reply };
  });
  const host = evalContext({ agents: () => agents });
  for (const part of ["workflow", "parity"])
    mkdirSync(join(host.paths.repositoryRoot, part, "src"), { recursive: true });
  return { files, agents, host };
}
const request = (records: readonly EvalRecord[]) => ({
  topic: "fix" as const,
  records,
  model: null,
  before: null,
  sourceFolder: null,
});

test("a retro of tasks gets whole tasks without hidden jobs, and the next one only new tasks", async () => {
  const { files, agents, host } = machine();
  const records = [
    job("wf-1", first, "hypothesis", 0),
    job("wf-1", first, "repair", 2),
    job("wf-1", hidden, "hypothesis", 1),
    job("wf-1", hidden, "repair", 5),
  ];
  const result = await runRetro(host, request(records));
  ok(result.ok);
  const { retro } = result;
  deepStrictEqual([retro.topic, retro.runs, retro.lastUtc], [
    "fix",
    { t1: `wf-1/${first}`, t2: `wf-1/${hidden}` },
    at(6),
  ]);
  deepStrictEqual(
    [...files.keys()].filter((path) => path.startsWith("tasks/")).sort(),
    ["tasks/t1/j1-hypothesis/record.json", "tasks/t1/j2-repair/record.json", "tasks/t2/j1-repair/record.json"],
  );
  equal([...files.values()].join("\n").includes(`wf-1/${hidden}/hypothesis`), false);
  match(agents.calls[0]!.prompt, /whole tasks of one\nkind, fix:/);
  const [stored] = await listRecords(host.store);
  deepStrictEqual(stored!.subject, { kind: "task-kind", id: "fix" });
  await rejects(runRetro(host, request(records)), SetupError);
  const later = [...records, job("wf-2", second, "repair", 9)];
  deepStrictEqual(ids(newPieces(countsOf("fix", later), readRetros(host.paths))), [
    `wf-2/${second}`,
  ]);
});

test("the table holds at most the newest tasks whose jobs fit", async () => {
  const { files, host } = machine({ outcome: "nothing", reason: "All is well.", findings: [] });
  // 30 repairs in each of 12 fixes: ten of them fit.
  const records = Array.from({ length: 360 }, (_, n) =>
    job("wf-1", `s-${Math.floor(n / 30)}`, "repair", n),
  );
  const result = await runRetro(host, request(records));
  ok(result.ok);
  const names = Object.values(result.retro.runs);
  deepStrictEqual([names.length, names[0], names.at(-1)], [10, "wf-1/s-2", "wf-1/s-11"]);
  const copied = [...files.keys()].filter((path) => path.startsWith("tasks/"));
  deepStrictEqual([result.retro.read.length, copied.length], [4, 48]);
});

test("a finding about tasks cannot go to tuning", () => {
  deepStrictEqual(exitsOf("fix"), ["eval-case", "tooling-debt"]);
});

test("a retro from before tasks had some is still read", () => {
  const { host } = machine();
  const folder = retroFolder(host.paths, "retro-1");
  mkdirSync(folder, { recursive: true });
  const old = {
    schemaVersion: 1, retroId: "retro-1", jobKind: "review", trial: false, endedUtc: at(1),
    record: "r", lastUtc: at(0), open: [], runs: {}, read: [],
    answer: { outcome: "nothing", reason: "All is well.", findings: [] },
  };
  writeFileSync(join(folder, "retro.json"), JSON.stringify(old));
  deepStrictEqual(readRetros(host.paths).map((retro) => [retro.schemaVersion, retro.topic]), [
    [4, "review"],
  ]);
});

const settings: HarnessSettings = {
  retro: {
    default: { after: [9], thenEvery: 9 },
    jobs: {},
    tasks: { fix: { after: [2] } },
  },
};

test("tasks have numbers of their own, and the loop starts their retros", () => {
  deepStrictEqual(retroNumbers(settings, "fix"), { after: [2], thenEvery: 9 });
  deepStrictEqual(retroNumbers(settings, "discovery"), { after: [9], thenEvery: 9 });
  deepStrictEqual(retroNumbers(readHarnessSettings(), "goal-step").after, [5, 10, 20, 40]);
  const records = [job("wf-1", "d-1", "repair", 1), job("wf-1", "d-1", "review", 2)];
  const due = (more: readonly EvalRecord[]) =>
    dueRetro([...records, ...more], () => true, settings, [], now, {
      ended: [],
      of: () => null,
    });
  equal(due([]), null);
  equal(due([job("wf-1", "d-2", "repair", 3)]), "fix");
});

test("the command counts tasks and takes either a job or a task", async () => {
  const lines: string[] = [];
  const { host } = machine();
  const context: RetroContext = {
    records: async () => [job("wf-1", first, "repair", 1), job("wf-1", second, "repair", 2)],
    ends: () => () => true,
    goals: () => () => null,
    openGoals: () => new Set<string>(),
    retros: () => readRetros(host.paths),
    findings: () => [],
    retro: (asked) => runRetro(host, asked),
    settings: () => settings,
    now: host.now,
    log: (line) => lines.push(line),
  };
  await runRetroCommand(["counts"], context);
  ok(lines.includes("fix: 2 of 2 tasks count; a retro is due"), lines.join("\n"));
  ok(lines.includes("goal-step: no tasks"));
  equal(await runRetroCommand(["run", "--task", "fix"], context), 0);
  ok(lines.includes(`   wf-1/${first}: Both change one line.`));
  for (const args of [[], ["--job", "review", "--task", "fix"], ["--task", "review"]])
    await rejects(runRetroCommand(["run", ...args], context), SetupError);
});

import { deepEqual, equal, match } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import { defineGoal } from "../src/engine/intent-loop.js";
import { assignments, researchHandoff, researchQuestions } from "../src/engine/research-handoff.js";
import type { PersonAnswer } from "../src/goal/intent-schemas.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import type { JobCall, Reply } from "./diagnosis-harness.js";
import { fixtureGoal, type GoalReplies } from "./goal-fixtures.js";
import { decidedFiles, newBeside } from "./gsd-path-project.js";
import { wave } from "./gsd-path-wave.js";

const intentFile = ".project/intent/INTENT.md";
const decisionsFile = ".project/research/SYNTHESIS.md";
const mapFile = ".project/research/evidence-codebase.md";
const auditFile = ".project/research/DOCS-AUDIT.md";
const evidence = (dimension: string) => `.project/research/evidence-${dimension}.md`;

const open = "Which `reader` keeps the order?";
const plain = decidedFiles[intentFile]!;
const intent = plain.replace(
  "## Open questions\n\n- None",
  `## Open questions\n\n- [RESEARCH] ${open}`,
);
const map = "# Evidence — codebase\n\nRepo root: /copy\n\n## Map\n\n- **Stack**: C#\n";

/** An audit that finds nothing to test in the documents of the prompt's inventory. */
const audit = ({ prompt }: JobCall) => {
  const listed = prompt
    .split("one path a line:\n")[1]!
    .split("\n\n")[0]!
    .split("\n")
    .filter(Boolean);
  const none = ["verified", "stale", "aspirational", "unverifiable"];
  return `# Docs Audit

Repo root: /copy
Audited: 2026-12-27
Audited HEAD: ${/Audited HEAD: (\S+)/.exec(prompt)![1]}
Alignment mode: no

## Summary

| Verdict | Count |
|---------|-------|
${none.map((verdict) => `| ${verdict} | 0 |`).join("\n")}
| descriptive docs (no testable claims) | ${listed.length} |

## Descriptive docs

${listed.map((path) => `- ${path}`).join("\n")}

## User rulings

| Queue # | Ruling | User's words | Planned |
|---------|--------|--------------|---------|

## Remediation queue
`;
};

const found = (dimension: string, answer = "The streaming one.") => `# Evidence — ${dimension}

Dimension: ${dimension}
Questions assigned: ${open}

## Finding: It streams

- **Claim**: The streaming reader keeps the order.
- **Source**: https://example.invalid/reader
- **Confidence**: high
- **Why it matters here**: SC1 needs the order.

## Assigned questions — answers

- ${open} → ${answer}
`;

/** Leaves these files behind and answers. */
function leaves(call: JobCall, files: Readonly<Record<string, string>>, more: object = {}): Reply {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(call.workspace.folder, path)), { recursive: true });
    writeFileSync(join(call.workspace.folder, path), text);
  }
  return { answer: { outcome: "written", summary: "Done.", ...more } };
}
const wrote = (research: string[][] = []) => ({ questions: [], research });
const question = { question: "Keep old files?", why: "It adds a reader.", options: ["yes", "no"] };
const asks: Reply = {
  answer: { outcome: "ask", summary: "One is open.", questions: [question], research: [] },
};

const standard: GoalReplies = {
  "goal-inspect": (call) =>
    call.prompt.includes("frozen inventory")
      ? leaves(call, { [auditFile]: audit(call) })
      : leaves(call, { [mapFile]: map }),
  "goal-define": (call) => leaves(call, { [intentFile]: intent }, wrote([["stack", "pitfalls"]])),
  "goal-research": (call) => {
    const dimension = /one dimension for this goal: (\w+)/.exec(call.prompt)![1]!;
    return leaves(call, { [evidence(dimension)]: found(dimension) });
  },
  "goal-decide": (call) =>
    leaves(call, { [decisionsFile]: decidedFiles[decisionsFile]!, [intentFile]: plain }, wrote()),
};

/** A new goal, and its way to a person's approval by a harness that may be started again. */
async function goal(replies: GoalReplies = {}) {
  const calls: JobCall[] = [];
  const run = await wave(
    Object.fromEntries(
      Object.entries({ ...standard, ...replies }).map(([kind, reply]) => [
        kind,
        (call: JobCall, attempt: number) => {
          calls.push(call);
          return reply(call, attempt);
        },
      ]),
    ),
  );
  writeFileSync(join(run.folder, "README.md"), "# A model\n");
  execFileSync("git", ["-C", run.folder, "add", "README.md"]);
  execFileSync("git", ["-C", run.folder, "commit", "-q", "-m", "readme"]);
  const { engine, project } = await newBeside(run.folder, run.root);
  const waits: number[] = [];
  const dependencies = {
    ...run.dependencies,
    engine,
    agents: () => run.agents,
    createScratchFolder,
    quota: new QuotaWaiter("test", async (time) => void waits.push(time)),
  };
  const { threadId, options, goal: state } = run.shared;
  const read = (path: string) => readFileSync(join(project, path), "utf8");
  return {
    calls,
    waits,
    read,
    project,
    kinds: run.kinds,
    phase: () => /^phase: (\S+)\nstatus: (\S+)/m.exec(read(".project/STATE.md"))!.slice(1),
    define: (answers: readonly PersonAnswer[] = []) =>
      defineGoal(
        dependencies,
        {
          threadId,
          options,
          goal: fixtureGoal,
          assessment: state.assessment!,
          answers,
          report: "{}",
          project,
          records: join(run.root, "intent"),
        },
        new AbortController().signal,
      ),
  };
}

test("a new goal is inspected, defined, researched and decided, and stops for the approval", async () => {
  const run = await goal();
  const end = await run.define();
  equal(end.reason, null);
  deepEqual(end.questions, []);
  equal(end.jobs.length, 6);
  deepEqual(run.phase(), ["decide", "done"]);
  match(run.read(".project/STATE.md"), /^milestone: plain-model$/m);
  // The records name the project, not the copy that a job worked in.
  equal(run.read(auditFile).includes(`Repo root: ${run.project}\n`), true);
  // The decisions took the answered question out of the intent.
  equal(run.read(intentFile).includes("[RESEARCH]"), false);
  deepEqual(
    run.calls.filter((call) => call.web).map((call) => call.kind),
    ["goal-research", "goal-research"],
  );
  // Run again, it does nothing.
  equal((await run.define()).reason, null);
  equal(run.calls.length, 6);
});

test("a question waits for a person's answer, which the next job gets", async () => {
  const run = await goal({
    "goal-define": (call, attempt) =>
      attempt === 1 ? asks : leaves(call, { [intentFile]: plain }, wrote()),
  });
  const first = await run.define();
  deepEqual(first.questions, [question]);
  match(first.reason!, /wait for an answer: 1/);
  deepEqual(run.phase(), ["define", "active"]);
  await run.define();
  equal(run.calls.length, 3);
  const said = { question: question.question, answer: "No, never.", date: "2026-12-27" };
  equal((await run.define([said])).reason, null);
  match(run.calls[3]!.prompt, /No, never\./);
  // Nothing was left open, so nothing was researched.
  deepEqual(run.kinds(), [
    "goal-inspect",
    "goal-inspect",
    "goal-define",
    "goal-define",
    "goal-decide",
  ]);
});

test("what a gate refuses is done again, and only that", async () => {
  const run = await goal({
    "goal-inspect": (call, attempt) =>
      call.prompt.includes("frozen inventory") && !call.prompt.includes("sent back")
        ? leaves(call, { [auditFile]: audit(call).replace("- README.md\n", "") })
        : call.prompt.includes("Map the code") && !call.prompt.includes("sent back")
          ? leaves(call, { [mapFile]: "# Evidence — codebase\n" })
          : standard["goal-inspect"]!(call, attempt),
    "goal-research": (call, attempt) =>
      call.prompt.includes("this goal: pitfalls") && !call.prompt.includes("sent back")
        ? leaves(call, { [evidence("pitfalls")]: "nothing" })
        : standard["goal-research"]!(call, attempt),
  });
  equal((await run.define()).reason, null);
  deepEqual(run.kinds(), [
    ...["goal-inspect", "goal-inspect", "goal-inspect", "goal-inspect", "goal-define"],
    ...["goal-research", "goal-research", "goal-research", "goal-decide"],
  ]);
  equal(
    run.calls.slice(2, 4).some(({ prompt }) => /not audited: README\.md/.test(prompt)),
    true,
  );
  match(run.calls[7]!.prompt, /this goal: pitfalls/);
});

test("an intent that stays wrong ends the work, as does an answered question asked again", async () => {
  const wrong = await goal({
    "goal-define": (call, attempt) =>
      attempt === 1
        ? leaves(call, { [intentFile]: intent }, wrote())
        : leaves(call, { [intentFile]: plain.replace(/\| N1 .*\n/, "") }, wrote()),
  });
  const end = await wrong.define();
  match(end.reason!, /define was refused 3 times: GSD Path's check failed/);
  match(wrong.calls[3]!.prompt, /1 questions tagged \[RESEARCH\]/);
  deepEqual(wrong.phase(), ["define", "active"]);
  const again = await goal({ "goal-define": () => asks });
  const said = { question: question.question, answer: "No.", date: "2026-12-27" };
  match((await again.define([said])).reason!, /every question you asked has its answer/);
});

test("a usage limit keeps the finished work of the other jobs", async () => {
  const limit: Reply = { failure: { kind: "quota_exhausted", message: "limit" } };
  let limits = 0;
  const run = await goal({
    "goal-research": (call, attempt) =>
      call.prompt.includes("this goal: pitfalls") && limits++ === 0
        ? limit
        : standard["goal-research"]!(call, attempt),
  });
  equal((await run.define()).reason, null);
  equal(run.waits.length, 1);
  equal(run.kinds().filter((kind) => kind === "goal-research").length, 3);
  equal(existsSync(join(run.project, evidence("stack"))), true);
});

test("a handoff keeps any question as it is written", () => {
  const asked = ["Is `a` or ``b`` right?", "Plain?"];
  const text = asked.map((item) => `- [RESEARCH] ${item}`).join("\r\n");
  deepEqual(researchQuestions(text), asked);
  const read = assignments(researchHandoff(asked, [["stack"], ["stack", "domain"]]));
  deepEqual(read, { domain: ["Plain?"], stack: asked, pitfalls: [], similar: [] });
});

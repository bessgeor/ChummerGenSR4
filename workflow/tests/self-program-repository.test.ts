import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { InMemoryStore } from "@langchain/langgraph";
import { resolveAgentSettings } from "../src/agents/agent-settings.js";
import type { ComposedWorkflow } from "../src/compose-workflow.js";
import { QuotaWaiter } from "../src/diagnosis/quota-waiter.js";
import { admit, emptyRegistry, registryPaths, writeRegistry } from "../src/discovery/registry.js";
import type { ScenarioAction } from "../src/discovery/registry-document.js";
import { actionsSha256 } from "../src/discovery/scenario-cases.js";
import type { EvalContext } from "../src/evals/eval-context.js";
import { processOpenSpecCli } from "../src/fixes/fix-archiver.js";
import { harnessRoot } from "../src/harness-root.js";
import { createScratchFolder } from "../src/host/scratch-folder.js";
import { withAppSource } from "../src/loop-driver/app-source.js";
import { loopPaths } from "../src/loop-driver/loop-document.js";
import { hostLoopSteps } from "../src/loop-driver/run-loop.js";
import { workflowPaths } from "../src/paths.js";
import { projectVariable } from "../src/project-root.js";
import { readRepairs } from "../src/self/failure.js";
import { programRepository } from "../src/self/program-repository.js";
import { processNode } from "../src/self/self-checks.js";
import { repairAfter } from "../src/self/self-repair.js";
import { FakeAgents, type Reply } from "./discovery-harness.js";
import { publishingRepository } from "./publication-fixtures.js";
import { fixtureRules } from "./review-rules-fixtures.js";

const app = "Chummer/a.cs";
const character = "parity/fixtures/characters/a.chum";
const reader = "workflow/src/diagnosis/context.ts";
const judge = "workflow/src/evals/grader.ts";
const newTest = "workflow/tests/context-field.test.ts";

/** A project and a harness in a repository each, with a `origin` and a GitHub of their own. */
function twoRepositories() {
  const project = publishingRepository({ [app]: "app\n", [character]: "<character/>\n" });
  const harness = publishingRepository({ [reader]: "old\n", [judge]: "old\n" });
  return { project, harness };
}

type Repository = ReturnType<typeof publishingRepository>;

const branches = ({ plain }: Repository) =>
  plain("ls-remote", "--heads", "origin")
    .split("\n")
    .map((line) => line.split("refs/heads/")[1]);
const head = ({ plain }: Repository) => plain("rev-parse", "HEAD");

/** Writes a case into the project's working tree, as a discovery does. */
function discover({ folder }: Repository): void {
  const actions: ScenarioAction[] = [{ type: "capture", name: "after" }];
  const entry = {
    case: "build-a@one",
    fixtureCase: "build-a",
    mode: "build" as const,
    scenario: "one",
    fixture: "../fixtures/characters/a.chum",
    actions,
    actionsSha256: actionsSha256("build-a", actions),
    target: "frmCreate#one",
    sourceSha256: "a".repeat(64),
    proofs: { controls: ["frmCreate.txtName"], interactions: [] },
    visual: { outcome: "clear" as const, differing: [] },
    provenance: { thread: "disc-1", runId: "run-1", records: ["disc-1/rank/1"] },
    admittedUtc: "2026-12-23T10:01:00.000Z",
  };
  const registry = emptyRegistry({ startupDelaySeconds: 3, settleMilliseconds: 300 });
  writeRegistry(registryPaths(folder), admit(registry, [entry]).registry);
}

/** What a loop on the project publishes after a thread, by the steps it runs with. */
function publishRound(project: Repository) {
  const context = {
    branchGit: project.git,
    paths: workflowPaths(project.folder),
    store: new InMemoryStore(),
  } as unknown as EvalContext;
  const steps = hostLoopSteps("loop-1", {
    paths: loopPaths(project.folder),
    workflow: {} as ComposedWorkflow,
    threadFolder: context.paths.threadFolder,
    evalContext: context,
    gh: project.gh,
    now: project.now,
    log: (line) => project.lines.push(line),
  });
  return steps.publish();
}

/** The supervisor's repair of the program after a failure of that loop; `file` holds the cause. */
function repair(project: Repository, harness: Repository, file: string) {
  const isJudge = file === judge;
  const plan = {
    outcome: isJudge ? "propose" : "repair",
    cause: "A field is lost.",
    reason: "The log names it.",
    title: "Read the field",
    instructions: ["Read it."],
    test: "Reads it.",
    effect: isJudge ? "neutral" : null,
  };
  const agents = new FakeAgents((job): Reply => {
    if (job.kind === "self-plan") return { answer: plan };
    if (job.kind === "self-review") {
      return { answer: { verdict: "approve", findings: [], summary: "Sound." } };
    }
    for (const [path, text] of [[file, "new\n"], [newTest, "test\n"]] as const) {
      mkdirSync(dirname(join(job.workspace.folder, path)), { recursive: true });
      writeFileSync(join(job.workspace.folder, path), text);
    }
    return { answer: { outcome: "changed", reason: "As planned.", summary: "Reads it." } };
  });
  const selfFolder = join(project.folder, "out", "self");
  const repository = programRepository(harness.folder, join(selfFolder, "set-aside"), harness.gh);
  const dependencies: Parameters<typeof repairAfter>[0] = {
    ...repository,
    agents: () => agents,
    createScratchFolder,
    quota: new QuotaWaiter("process-1", async () => {}),
    now: harness.now,
    log: (line) => harness.lines.push(line),
    store: new InMemoryStore(),
    settings: resolveAgentSettings(undefined, {}),
    selfFolder,
    newRepairId: () => "self-1",
    openSpec: processOpenSpecCli(harnessRoot),
    names: ["DESKTOP-1"],
    node: async () => ({ passed: true, output: "" }),
    check: async () => null,
    reviewRules: () => fixtureRules,
    runFiles: () => ({ folders: [], loopJson: "{}" }),
    sleep: harness.pass,
    stopRequested: () => false,
  };
  const log = ["Setup error: TypeError: x is undefined"];
  return repairAfter(dependencies, { loopId: "loop-1", exitStatus: 3, log });
}

test("a case goes to the project's repository and a repair of the program to the harness's", async () => {
  const { project, harness } = twoRepositories();
  discover(project);
  const published = await publishRound(project);
  equal(published.failure, null, project.lines.join("\n"));
  const checkout = head(project);
  const repaired = await repair(project, harness, reader);
  ok(repaired.goOn, repaired.reason);

  const pulls = ({ pulls }: Repository) => pulls.map((pull) => [pull.branch, pull.state]);
  deepStrictEqual(pulls(project), [["loop-cases/disc-1", "MERGED"]], project.lines.join("\n"));
  deepStrictEqual(pulls(harness), [["loop-self/self-1", "MERGED"]]);
  deepStrictEqual(branches(project), ["loop-cases/disc-1", "main"]);
  deepStrictEqual(branches(harness), ["loop-self/self-1", "main"]);

  // The harness's checkout runs the repair; the project's stays where it was, with the records.
  equal(readFileSync(join(harness.folder, reader), "utf8"), "new\n");
  equal(head(project), checkout);
  ok(!existsSync(join(project.folder, reader)));
  ok(!existsSync(join(harness.folder, "out")));
  deepStrictEqual(
    readRepairs(join(project.folder, "out", "self")).map((item) => item.outcome),
    ["merged"],
  );
});

test("a proposal waits as an open pull request of the harness's repository", async () => {
  const { project, harness } = twoRepositories();
  const result = await repair(project, harness, judge);
  equal(result.waitsFor, harness.pulls[0]?.url, result.reason);
  deepStrictEqual([harness.pulls[0]?.branch, harness.pulls[0]?.state], ["loop-proposal/self-1", "OPEN"]);
  deepStrictEqual([project.pulls.length, branches(project)], [0, ["main"]]);
});

test("the app of a trial comes from the project's commit when the harness lies elsewhere", async () => {
  const { folder, git } = publishingRepository({ [app]: "app\n" });
  const out = join(folder, "out", "self", "ability-1");
  mkdirSync(out, { recursive: true });
  // An unfinished edit in the project's checkout is not part of the app.
  writeFileSync(join(folder, app), "edited\n");
  let used = "";
  const build = async (source: string) => {
    used = source;
    return readFileSync(join(source, app), "utf8");
  };
  equal(await withAppSource(folder, "tree", out, build), "app\n");
  ok(!existsSync(used) && !git(["worktree", "list"]).includes("app-source"));
  await rejects(withAppSource(folder, "tree", out, async () => Promise.reject(new Error("no"))), /no/);
  ok(!existsSync(used));
  equal(await withAppSource(harnessRoot, "tree", out, async (source) => source), "tree");
});

test("the tests of a change run with its own source tree as their project", async () => {
  const tree = createScratchFolder("own-project-").path;
  const sample = join(tree, "workflow", "tests", "sample-project");
  mkdirSync(sample, { recursive: true });
  const script = `process.stdout.write(String(process.env.${projectVariable}))`;
  const project = async () => (await processNode()(tree, ["-e", script])).output;
  const before = process.env[projectVariable];
  process.env[projectVariable] = harnessRoot;
  try {
    // The harness alone has only its sample project.
    equal(await project(), sample);
    writeFileSync(join(tree, "workflow", "adapter.json"), "{}\n");
    equal(await project(), "undefined");
  } finally {
    if (before === undefined) delete process.env[projectVariable];
    else process.env[projectVariable] = before;
    rmSync(tree, { recursive: true, force: true });
  }
});

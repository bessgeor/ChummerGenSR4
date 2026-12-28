import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  gsdPathEnvironment,
  openGsdPath,
  type GsdPath,
  type GsdPathResult,
} from "../src/engine/gsd-path.js";
import { taskCheck, wholeCheck } from "../src/engine/proofs.js";

const intent = `# Intent — two files

Lane: standard

Review panel: off

Finding skeptics: off

Surfaces: none

## Summary

Two files are written.

## Problem

They are missing.

## Users

One developer.

## Success criteria

1. The file src/t001.txt exists.

## Edge coverage

| Edge | Criterion | Category | Disposition | Detail |
|------|-----------|----------|-------------|--------|
| E1 | SC1 | none | dismissed | no data shape |

## Prohibitions

| Prohibition | Criterion | Must not | Disposition | Detail |
|-------------|-----------|----------|-------------|--------|
| N1 | all | none | dismissed | affects nobody |

## Scope: in

- files

## Scope: out (vetoes)

- nothing else

## Constraints

- none

## Risks

- none

## Open questions

- None

## Corrections
`;

const research = `# Research Handoff

Phase: research
Status: complete
Intent: \`.project/intent/INTENT.md\`

## Dispatch

- \`domain\` — skipped → none — no open question
- \`stack\` — skipped → none — no open question
- \`pitfalls\` — skipped → none — no open question
- \`similar\` — skipped → none — no open question

## Question assignments

- none
`;

const synthesis = `# Synthesis

## Settled

- Plain text files (INTENT.md § Scope: in)

## Decisions

### Content

- **Decision**: Each file holds one line.
- **Runner-up**: Empty files; lost because they show nothing.
- **Evidence**: INTENT.md § Summary
- **Confidence**: high

## For the planner

- **Wave-1 blockers**: the first file
- **Walking skeleton**: the first file
- **Pitfalls → tasks**: an empty file → the first task

## User rulings

- None

## Still unknown

- None
`;

const state = (phase: string, status: string) => `---
pipeline: gsd-path/v2
project: files
milestone: m1
phase: ${phase}
status: ${status}
branch: gsd-path/M001
archive: null
integration_default: direct
integration: direct
integration_source: default
default_branch: main
---

# Project State

## Log

- 2026-12-27 — plan — planning started
`;

/** A task of the scratch plan. The first one serves the only success criterion. */
export type PlannedTask = {
  readonly id: string;
  readonly wave?: number;
  readonly deps?: readonly string[];
  readonly files?: readonly string[];
  readonly serves?: boolean;
  /** Fields of the harness's own, each a list or one value. */
  readonly own?: Readonly<Record<string, string | readonly string[]>>;
};

const filesOf = ({ id, files }: PlannedTask) => files ?? [`src/${id.toLowerCase()}.txt`];

function plan(tasks: readonly PlannedTask[], reviews: number): string {
  const waves = [...new Set(tasks.map((task) => task.wave ?? 1))].sort((a, b) => a - b);
  const served = tasks.filter((task) => task.serves ?? task === tasks[0]);
  const needs = tasks.flatMap((task) => (task.deps ?? []).map((dep) => ({ id: task.id, dep })));
  return `# Plan — files

Project verify: \`${wholeCheck}\`

## Config

- max_review_cycles: ${reviews}
- wave_budget: none
- review_panel: off
- finding_skeptics: off

${waves.map((wave) => `## Wave ${wave} — files\n\nGoal: files\nReview depth: ${wave === 1 ? "full" : "verify-only"}\n`).join("\n")}
## Intent coverage

| Criterion | Task | Acceptance |
|-----------|------|------------|
${served.map(({ id }) => `| SC1 | ${id} | AC1 |`).join("\n")}

## Dependency notes

${needs.map(({ id, dep }) => `- ${id} needs ${dep}: it goes on with its file.`).join("\n") || "- None"}
`;
}

const task = (given: PlannedTask, isFirst: boolean) => {
  const { id, wave, deps, serves, own } = given;
  const files = filesOf(given);
  const fields = Object.entries(own ?? {}).map(([name, value]) =>
    typeof value === "string"
      ? `${name}: ${value}\n`
      : `${name}:\n${value.map((item) => `  - ${item}\n`).join("")}`,
  );
  return `---
id: ${id}
title: Write ${files[0]}
wave: ${wave ?? 1}
deps: [${(deps ?? []).join(", ")}]
status: pending
agent: null
base: null
worktree: null
task_branch: null
files:
${files.map((path) => `  - ${path}`).join("\n")}
${fields.join("")}---

# ${id} — Write ${files[0]}

## Context

It is missing.

## Approach

- Write ${files.join(" and ")}.

## Interface contract

- None

## Intent coverage

- ${(serves ?? isFirst) ? "SC1" : "None"}

## Acceptance criteria

1. ${files[0]} exists.

## Verify

\`\`\`bash
${taskCheck(files)}
\`\`\`

Heavy: no

## Log

- 2026-12-27 — created by planner
`;
};

/** The shell that the engine runs checks in: on Windows that of Git, not the one of the system. */
export function shell(): string {
  const named = process.env["GSD_PATH_BASH"];
  if (named !== undefined || process.platform !== "win32") return named ?? "bash";
  const programs = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
  return join(programs, "..", "..", "..", "bin", "bash.exe");
}

/** What a round of GSD Path's build reports. */
export type Round = {
  readonly status: string;
  readonly landed: readonly { readonly task: string }[];
  readonly questions: readonly { readonly task_id: string; readonly question: string }[];
  readonly blocked: readonly { readonly task_id: string; readonly reason: string }[];
};

const engineFolders = (work: string) => ({
  home: join(work, "home"),
  worktrees: join(work, "worktrees"),
  proofs: join(work, "proofs"),
});

/** Runs a script of the engine, which has to print what it did. */
async function report(engine: GsdPath, ...given: Parameters<GsdPath["run"]>): Promise<GsdPathResult> {
  const result = await engine.run(...given);
  if (result.status !== 0 && result.stdout.trim() === "") throw new Error(result.stderr);
  return result;
}

type Files = Readonly<Record<string, string>>;

/** The files of a plan with the given tasks, each wave with at most `reviews` reviews. */
export const planFiles = (tasks: readonly PlannedTask[], reviews = 3): Files => ({
  ".project/plan/PLAN.md": plan(tasks, reviews),
  ...Object.fromEntries(
    tasks.map((item) => [`.project/tasks/${item.id}-write.md`, task(item, item === tasks[0])]),
  ),
});

/** The engine's records of a goal whose decisions are made. */
export const decidedFiles: Files = {
  ".project/STATE.md": state("decide", "done"),
  ".project/intent/INTENT.md": intent,
  ".project/research/RESEARCH.md": research,
  ".project/research/SYNTHESIS.md": synthesis,
};

function writeFiles(project: string, files: Files): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), text);
  }
}

/**
 * Writes the engine's records with a plan of the given tasks into a project, and approves it. Each
 * wave has at most `reviews` reviews.
 */
export async function approvePlan(
  engine: GsdPath,
  project: string,
  tasks: readonly PlannedTask[],
  reviews = 3,
) {
  const planning = { ".project/STATE.md": state("plan", "active") };
  writeFiles(project, { ...decidedFiles, ...planning, ...planFiles(tasks, reviews) });
  const options = { cwd: project, env: engine.variables, encoding: "utf8" } as const;
  const head = execFileSync("git", ["rev-parse", "HEAD"], options).trim();
  const args = ["approve-plan", "--repo", project, "--kind", "plan", "--expected-head", head];
  const approved = await report(engine, "workflow", args, project);
  if (approved.status !== 0) throw new Error(approved.stdout);
}

/** The engine on a worktree of an existing repository, beside the one a thread works in. */
async function worktreeBeside(repository: string, work: string) {
  const project = join(work, "project");
  const folders = engineFolders(work);
  const engine = await openGsdPath(folders);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repository, env: engine.variables, encoding: "utf8" }).trim();
  const branch = git("branch", "--show-current");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(work, "origin.git")]);
  git("remote", "add", "origin", join(work, "origin.git"));
  git("push", "-q", "origin", `${branch}:main`);
  git("fetch", "-q", "origin");
  git("remote", "set-head", "origin", "--auto");
  git("worktree", "add", "-q", "-b", "gsd-path/M001", project);
  return { engine, project, proofs: folders.proofs };
}

/** The same with an approved plan of the given tasks. */
export async function engineBeside(
  repository: string,
  work: string,
  tasks: readonly PlannedTask[],
  reviews?: number,
) {
  const beside = await worktreeBeside(repository, work);
  await approvePlan(beside.engine, beside.project, tasks, reviews);
  return beside;
}

/** The same with a goal whose decisions are made and which has no plan yet. */
export async function decidedBeside(repository: string, work: string) {
  const beside = await worktreeBeside(repository, work);
  writeFiles(beside.project, decidedFiles);
  return beside;
}

/** The same with a goal on which nothing is done yet. */
export async function newBeside(repository: string, work: string) {
  const beside = await worktreeBeside(repository, work);
  const start = state("inspect", "active").replace("milestone: m1", "milestone: null");
  writeFiles(beside.project, { ".project/STATE.md": start });
  return beside;
}

/** A scratch project with an approved plan whose only wave has the given tasks. */
export async function plannedProject(work: string, tasks: readonly string[]) {
  const project = join(work, "project");
  const folders = engineFolders(work);
  const engine = await openGsdPath(folders);
  mkdirSync(project);
  const env = gsdPathEnvironment(process.env, folders);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: project, env, encoding: "utf8" }).trim();
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(work, "origin.git")]);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("remote", "add", "origin", join(work, "origin.git"));
  writeFileSync(join(project, "README.md"), "# Files\n");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("push", "-q", "-u", "origin", "main");
  git("remote", "set-head", "origin", "--auto");
  git("checkout", "-q", "-b", "gsd-path/M001");
  await approvePlan(engine, project, tasks.map((id) => ({ id })));
  return {
    project,
    git,
    proofs: folders.proofs,
    /** Runs a check as the engine does, in the project's folder. */
    check: (command: string) =>
      spawnSync(shell(), ["-c", command], { cwd: project, env, encoding: "utf8" }),
    /** A round of the wave with `command` for each task, for at most `seconds`. */
    round: async (command: string, seconds = 60): Promise<Round> => {
      const args = ["round", "--repo", project, "--wave", "1", "--child-command", command];
      const limits = ["--capacity", "2", "--wait", String(seconds), "--max-attempts", "3"];
      return JSON.parse((await report(engine, "dispatch", [...args, ...limits], project)).stdout) as Round;
    },
    answer: (id: string) =>
      report(
        engine,
        "dispatch",
        ["answer", "--repo", project, "--task-id", id, "--answer", "go on"],
        project,
      ),
  };
}

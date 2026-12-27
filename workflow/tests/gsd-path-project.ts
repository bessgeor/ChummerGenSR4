import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gsdPathEnvironment, openGsdPath, type GsdPathResult } from "../src/engine/gsd-path.js";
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

- **Wave-1 blockers**: none

## Still unknown

- None
`;

const state = `---
pipeline: gsd-path/v2
project: files
milestone: m1
phase: plan
status: active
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

const plan = `# Plan — files

Project verify: \`${wholeCheck}\`

## Config

- max_review_cycles: 3
- wave_budget: none
- review_panel: off
- finding_skeptics: off

## Wave 1 — files

Goal: files
Review depth: full

## Intent coverage

| Criterion | Task | Acceptance |
|-----------|------|------------|
| SC1 | T001 | AC1 |

## Dependency notes

- None
`;

const task = (id: string) => {
  const path = `src/${id.toLowerCase()}.txt`;
  return `---
id: ${id}
title: Write ${path}
wave: 1
deps: []
status: pending
agent: null
base: null
worktree: null
task_branch: null
files:
  - ${path}
---

# ${id} — Write ${path}

## Context

It is missing.

## Approach

- Write ${path}.

## Interface contract

- None

## Intent coverage

- ${id === "T001" ? "SC1" : "None"}

## Acceptance criteria

1. ${path} exists.

## Verify

\`\`\`bash
${taskCheck([path])}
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

/** A scratch project with an approved plan whose only wave has the given tasks. */
export async function plannedProject(work: string, tasks: readonly string[]) {
  const project = join(work, "project");
  const folders = { home: join(work, "home"), worktrees: join(work, "worktrees"), proofs: join(work, "proofs") };
  const engine = await openGsdPath(folders);
  mkdirSync(project);
  const env = gsdPathEnvironment(process.env, folders);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: project, env, encoding: "utf8" }).trim();
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), text);
  };
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(work, "origin.git")]);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("remote", "add", "origin", join(work, "origin.git"));
  write("README.md", "# Files\n");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("push", "-q", "-u", "origin", "main");
  git("remote", "set-head", "origin", "--auto");
  git("checkout", "-q", "-b", "gsd-path/M001");
  write(".project/STATE.md", state);
  write(".project/intent/INTENT.md", intent);
  write(".project/research/RESEARCH.md", research);
  write(".project/research/SYNTHESIS.md", synthesis);
  write(".project/plan/PLAN.md", plan);
  for (const id of tasks) write(`.project/tasks/${id}-write.md`, task(id));

  const run = async (...given: Parameters<typeof engine.run>): Promise<GsdPathResult> => {
    const result = await engine.run(...given);
    if (result.status !== 0 && result.stdout.trim() === "") throw new Error(result.stderr);
    return result;
  };
  const approved = await run(
    "workflow",
    ["approve-plan", "--repo", project, "--kind", "plan", "--expected-head", git("rev-parse", "HEAD")],
    project,
  );
  if (approved.status !== 0) throw new Error(approved.stdout);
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
      return JSON.parse((await run("dispatch", [...args, ...limits], project)).stdout) as Round;
    },
    answer: (id: string) =>
      run("dispatch", ["answer", "--repo", project, "--task-id", id, "--answer", "go on"], project),
  };
}

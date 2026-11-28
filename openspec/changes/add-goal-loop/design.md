# Design

## Context

The workflow already has the parts a goal-driven loop needs: agent jobs on Claude Code and Codex with schemas and timeouts (`workflow/src/agents/`), owned git worktrees and merge commits (`workflow/src/git/`), a thread that captures, repairs and widens (`composeWorkflow`), eval records, datasets, certificates and prompt tuning (`workflow/src/evals/`, `workflow/src/tuning/`), and a checkpointed driver with stop, resume and pause (`workflow/src/loop-driver/`). What is missing is a stage that decides *what to change next* toward a stated goal, and a way to measure those decisions.

## Goals / Non-Goals

**Goals:**

- A goal states its own definition of done as commands, so "achieved" is decided by the source, not by an agent.
- Every agent decision of a run is an eval record with a label the run itself produces.
- A run interrupted at any node continues there.

**Non-Goals:**

- No parallel changes: one planned change at a time, its independent tasks may run side by side.
- No push and no pull request: the goal branch is local, as the workflow's branches are.
- No new repair logic: visual regressions go through the existing thread.

## Decisions

### Goal file

`goals/<goal>.json`, schema in `workflow/src/goal/goal-file.ts`:

```json
{
  "objective": "prose the planner and judge read",
  "gates": [{ "name": "…", "command": ["npm", "run", "…"], "desktop": false }],
  "metrics": [{ "name": "…", "command": ["…"], "target": 0 }],
  "areas": ["Core/**", "Chummer/**"],
  "budget": { "changes": 12, "modelMinutes": 2400 }
}
```

A gate passes when its command exits with 0 in the goal worktree; any other status, a timeout or a missing executable fails it, with its output kept. A metric command prints one JSON number on its last line; anything else is a failed assessment, not a zero. `desktop` gates take the desktop lane through the workflow's lane pool.

### The goal graph

`buildGoalGraph` in `workflow/src/goal/goal-graph.ts`, checkpointed in `out/goal/checkpoints.sqlite` under the run ID (`goal-<time>-<suffix>`), every node built with `pausable`:

```
START → assess → judge ─┬→ end (achieved: every gate passes)
                        └→ plan → validate ─┬→ plan (rejected, within retries)
                                            └→ approve → execute → assess
```

- `assess` runs gates and metrics, writes `assessment-<n>.json`, and compares metrics with the previous assessment.
- `judge` runs the judge job; its verdict is recorded, the gates' result routes.
- `plan` runs the planner with the objective, the failing gates with their output, the metrics and their history, the archived changes of earlier steps, and the source tree limited to the goal's areas. Its output is an OpenSpec change folder written under `openspec/changes/` in the goal worktree.
- `validate` is deterministic (see the proposal); it commits the accepted change on the goal branch.
- `approve` calls `interrupt()` unless the run is unattended; `--approve` resumes it with `Command({ resume: true })`.
- `execute` runs the change's tasks in dependency order (independent ones side by side, bounded by the profile) and archives the change with `openspec archive` when every task merged.

### Task execution

Each task gets a worktree on `goal/<goal>/<change>-t<n>` from the goal branch. The implementer job is writable in that worktree only. Checks are the commands the task's evidence names plus the type-check, build and tests of the areas it touched. The reviewer job is read-only and returns findings `{ severity: blocking|minor, file, line, summary }`. Fix rounds are bounded separately for findings and for failed checks. A `[desktop]` task runs `composeWorkflow(...).run` on its branch and passes only with `verified_for_scope`. A merged task is a merge commit on the goal branch; a branch that does not merge cleanly gets one fix round to rebase, then fails the change.

### Eval records and labels

The new job kinds `plan`, `implement`, `review`, `judge` write records through the existing eval-record store, with these labels:

| Kind | Label | From |
|---|---|---|
| plan | merged, metric delta, fix rounds, model time | the change's execution and the next assessment |
| implement | passed checks first time, fix rounds | the task's checks |
| review | finding acted on, changed the outcome | the fix round that followed |
| judge | agrees with the gates | the same assessment |

`plan` and `judge` join `evaluatedJobKinds`, with prompt versions, datasets frozen from their records, paired comparisons and certificates; `tune` gets them as targets.

### Fixture tests and live runs

Fixture tests use fake agents, fake gate commands and a temporary repository: every route of the graph, every failure, resume after each node, and the records. Only a live run shows that real agents can plan and land a change in this repository and that a desktop task's thread runs on a goal branch.

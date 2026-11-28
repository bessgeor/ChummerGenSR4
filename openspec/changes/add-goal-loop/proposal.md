# Proposal

## Why

The workflow repairs visual differences: every change it makes answers one discrepancy between the released executable and the rebuilt source. A larger engineering goal, such as moving the character model off a framework dependency, has no discrepancy to start from. It needs someone to state the goal, measure how far the source is from it, break the remaining work into changes, carry each change out, and decide when the goal is met. Today a person does all of that by hand, and none of the agents' decisions along the way are recorded or measured.

## What Changes

- **Goal files.** A goal is a JSON file under `goals/`, validated by a zod schema: its objective in prose, its **gates** (commands whose exit status says whether a criterion holds, each marked `desktop` when it needs a live run), its **metrics** (commands that print a JSON number the goal drives down to a target), the areas of the source a planned change may touch, and its budget (changes, model time).
- **`npm run goal`.** A driver, a checkpointed LangGraph graph, that works on one goal on a local branch `goal/<goal>` started from the current branch: `assess → judge → plan → approve → execute → assess …`. It ends `achieved` when every gate passes, `budget_exhausted`, `stopped`, or `failed`. `--resume`, `--stop`, `--status` and `--approve` act on a goal run by its ID.
- **Assess.** Runs the gates and metrics in the goal branch's worktree and records each result with its output. A metric that rises above its last recorded value after a change is a regression: the change is not merged.
- **Judge.** An agent reads the goal, the assessment and the diff since the last assessment and answers whether the goal is met, with the criteria it relied on. The gates decide: a judge that says "met" while a gate fails, or "not met" while every gate passes, is recorded as a disagreement and never ends or extends the run on its own.
- **Plan.** A planner agent proposes the next OpenSpec change (proposal, tasks with `(after: …)` dependencies and `[desktop]` marks, spec deltas) aimed at the gates and metrics still failing. A validator rejects a plan that fails `openspec validate --strict`, has more than eight tasks, names a missing or cyclic dependency, or touches files outside the goal's areas; a rejected plan is proposed again with the reasons, a bounded number of times.
- **Approve.** Before a planned change runs, the run waits for `npm run goal -- --approve <run>` unless it was started with `--unattended`, which needs a current certificate for the planner (as `npm start -- --unattended` needs one for its agents).
- **Execute.** Each task of the change runs in its own worktree on a branch from the goal branch: an implementer agent changes and commits, the deterministic checks run (type-check, build, tests, the change's named evidence), a reviewer agent reports findings, and fix rounds answer blocking findings and failed checks within a limit. A `[desktop]` task runs a workflow thread on its branch, so visual regressions are repaired by the existing repair and widening before the task merges. A task that passes is merged into the goal branch with a merge commit; one that fails stops the change and is reported.
- **Eval records.** Every planner, implementer, reviewer and judge job writes an eval record. Labels come from what followed: a plan's change merged or not, how far it moved the metrics, how many fix rounds it took and what it cost; a review finding was acted on and changed the outcome or not; a judge agreed with the gates or not. `npm run eval` scores, compares and certifies the planner and the judge like the existing job kinds, and `npm run eval -- tune auto` can tune their prompts.
- Nothing is pushed; the goal branch is merged into the branch the run started on only when the goal is achieved, as the workflow merges its fixes. Exit status: 0 for `achieved`, `budget_exhausted` or `stopped`, 2 for `failed`, 3 for a setup error (resumable).

Area: the workflow's tooling (`workflow/`), a new `goals/` folder and docs. The Chummer app, the parity tools and `bin/` are untouched by this change; a goal run changes them only through the changes it plans and merges. Evidence: workflow tests with fake agents and fake gates for each way a run ends, a rejected plan, a regressing metric, a failed task, a judge that disagrees, a resume after every node, and the eval records written; a live run of a small fixture goal through one planned change and one desktop task, with the canonical hash before and after.

## Capabilities

### New Capabilities

- `goal-loop`: goal files, the driver and its stages, approval, task execution, judging against gates, and the eval records of its agents.

### Modified Capabilities

- `agent-evaluation`: the planner and the judge are evaluated job kinds.

## Impact

- New: `workflow/src/goal/` with the `goal` npm script and tests; `goals/` with the goal file schema and an example goal used by the tests.
- Edited: the agent job kinds and eval job kinds (planner, implementer, reviewer, judge), the tuning targets, `AGENTS.md` and `README.md`.

# Let whole tasks look back, too

## Why

A retro looks at the runs of one kind of job. What goes wrong between jobs shows only when all jobs of a piece of work are seen together: a difference that is diagnosed, repaired and reviewed twice, or a goal step whose plan, change and review disagree.

## What Changes

- Four kinds of task get retros of their own: `fix` (the diagnosis, repair and review of one difference in one thread), `goal-step`, `discovery` (one thread's rank and scenarios) and `harness-change` (a repair or an ability of the harness's own code).
- A retro of tasks reads a table of the ended tasks, with every job of each in order, and up to 4 tasks in full.
- `workflow/harness.yaml` can give a kind of task numbers of its own under `tasks`. The default holds for the others.
- `npm run retro -- counts` and the dashboard list the tasks, `npm run retro -- run --task <kind>` runs one by hand, and the loop starts those that are due like the others.

A finding of a retro of tasks goes to an eval case or to tooling debt. Nothing acts on findings yet, and no part that judges is touched.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: retros of tasks.
- `harness-settings`: numbers for kinds of task.

## Impact

- New in `workflow/src/retro/`: `tasks.ts` and `look-back.ts`. New test `workflow/tests/retro-tasks.test.ts`.
- `retro.json` names what it is about in `topic` (version 2). Version 1 is still read.
- The record subject `task-kind`. A program from before this change refuses such records, so the loop, its supervisor and the dashboard load it together.
- `AGENTS.md`, `workflow/harness.yaml`.

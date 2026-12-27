# A goal looks back once it ended

## Why

Kinds of job and of task look back on their own work. Nothing looks at the whole way to a goal: the order of its tasks, steps that brought its measure no nearer, a tool that was built too late.

## What Changes

- The loop starts one retro of a goal each time the goal was met or given up because of met goals.
- It gets one line for each task of the goal, what each merged step brought by the goal's measure, the costs by kind of task, and some tasks in full.
- `npm run retro -- run --goal <name>` does it by hand. While the goal is worked on, that is a trial.

## Capabilities

### Modified Capabilities

- `reflection`: retros of goals.

## Impact

`workflow/src/retro/`, mainly the new `goal-table.ts`. The findings are stored like those of the other retros, and nothing acts on them yet. The other prompts stay as they are. Programs from before refuse the new subject kind `goal`, so loop and supervisor are restarted together.

# Keep a goal's records in the words of its measure

## Why

The records say "forbidden uses" for how far a goal is, which fits one goal only. And a model job's record doesn't name the goal it worked for, so its cost belongs to no goal until its thread ends.

## What Changes

- Steps, labels, outcomes and loops store what the goal's measure still finds, before and after. Those stored in the old words stay readable.
- Each model job of a thread names its goal, or that it has none. The costs per goal use it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: the goal of a job comes from its record.
- `self-fixing-loop`, `workflow-loop`: the words for a goal's progress.

## Impact

- `workflow/src/goal/`, `workflow/src/evals/eval-record.ts`, `workflow/src/loop-driver/loop-document.ts`, `workflow/src/retro/run-goals.ts`. An earlier program refuses the new records, so loop and supervisor load it together. No prompt changes.

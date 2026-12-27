# One develop and review block for the fix loop and the goal loop

## Why

The rounds in which a developer writes a change and a reviewer sends it back exist twice: once in the repair tries and once in the goal steps. The copies drifted apart. Some differences are meant, others are accidents, and nothing in the code tells which is which. A fix of the rounds has to be made in each copy, and the self-repair holds a third one.

## What Changes

- One block decides what is due after each job of a developer or reviewer.
- The repair tries and the goal steps run on it. Each states where it differs on purpose.
- Nothing else changes: the same jobs run with the same prompts, records and results.

## Capabilities

### New Capabilities

### Modified Capabilities

- `isolated-repair`: a try's rounds come from the shared block, with its rules stated.
- `goal-stage`: so do a step's.

## Impact

- `workflow/src/repair/`, `workflow/src/goal/`, `AGENTS.md`.

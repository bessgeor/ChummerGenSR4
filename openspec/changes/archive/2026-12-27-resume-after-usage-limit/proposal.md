# Go on after a usage limit

## Why

A usage limit throws finished work away. The fix loop waits and then starts the whole attempt over: the repair, the reviews and the revisions before the limit are paid a second time, and with several tries those of the other tries too. A repair of the program ends at the limit and the loop with it; the next one starts from a new plan. Only the goal loop goes on from the job that was stopped.

## What Changes

- An attempt of the fix loop goes on from its last finished job, also after a restart of the process.
- A repair of the program, a new ability and its revision wait for the limit and repeat only the stopped job.
- The record of a job that a limit stopped gets an ID of its own, so that the attempt keeps its number and IDs.
- No prompt changes, and nothing changes for work that meets no limit.

## Capabilities

### New Capabilities

### Modified Capabilities

- `isolated-repair`: an attempt goes on after a usage limit.
- `self-repair`: so does work on the program.

## Impact

- `workflow/src/repair/`, `workflow/src/self/self-work.ts`, `workflow/src/loop-driver/`, `workflow/src/git/worktrees.ts`, `AGENTS.md`.
- To load it, restart the loop between two rounds. A thread that waits for a limit when it is loaded starts its attempt over once more.

# Goals side by side

## Why

A loop with `--goals` takes one goal after another. A goal whose files nobody else touches does not have to wait for that. George asked for goals that are ready to run at the same time.

## What Changes

- The supervisor of a loop with `--goals` starts a loop for every further ready goal, when its areas are apart from those of every goal approved before it.
- Each such goal has a clone of the repository of its own for its whole life, next to the loop's folder.
- Between two threads the clone takes in what the default branch has.
- The loop takes no goal that has a folder, and none that shares files with one that is worked on there. Before it ends for lack of work it waits for the others.
- `--no-discovery` is allowed for a goal that only waits for its comparison.

## Capabilities

### Modified Capabilities

- `workflow-loop`: further goals beside the loop.

## Impact

New files in `workflow/src/loop-driver/`: `goal-folders.ts`, `beside-goals.ts`, `host-goals.ts`. Without `--goals` nothing changes. Today one goal waits for the other, so no second loop starts until a third goal is approved. That the second of two goals to merge is checked on top of the first is a change of its own.

# Give each goal a state and publish the record of a met one

## Why

That a goal was met is known only on the PC, and only for the coverage goal. So nothing can guard a finished goal in CI, and the loop cannot say which goal comes next.

## What Changes

- Each goal is proposed, waiting, approved or guarded, worked out from its file, the goal it comes after and the record of it being met. The loop names the states when it starts.
- A goal file without an approval can be read, but no thread works toward it.
- A met goal's record is published to `workflow/goals/met/` by a pull request of the loop.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: the states, and goals that are only proposed.
- `workflow-loop`: the record of a met goal as a pull request.

## Impact

- `workflow/src/goal/met-goal.ts`, `workflow/src/goal/goals-here.ts` and `workflow/src/publication/goal-publication.ts` are new. The loop may merge pull requests of one more kind of branch, `loop-goal/`.
- When a goal counts as met does not change. An earlier program refuses a `loop.json` with the new entry, so loop and supervisor load it together.

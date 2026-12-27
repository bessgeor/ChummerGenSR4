# The loop takes goals in order

## Why

A loop works toward the one goal its command line names. When that goal is met or given up the loop ends, and a person has to start the next one. A goal can also wait only for a goal of coverage, so a third goal could not follow the second.

## What Changes

- New option `--goals` of `npm run loop`, instead of `--goal`: before each thread the loop takes the goal that was approved first of those that are ready. It leaves a goal with which it gets no further and goes on with the next.
- A goal can wait for any other goal, and a coverage goal can be worked on by itself: `--goal coverage`.
- A loop with `--goal`, or without a goal, does what it did.

## Capabilities

### New Capabilities

### Modified Capabilities

- `workflow-loop`: the option, the choice of a goal, when one is left, and what `loop.json` records of it.
- `goal-stage`: the order of ready goals, and that a goal waits for any other.
- `coverage-goal`: a coverage goal by itself.

## Impact

- `workflow/src/loop-driver/`, `workflow/src/goal/` and `workflow/src/options/`. No prompt and no judging changes.
- `loop.json` gets fields that an earlier program refuses, only in a loop with `--goals`. The live loop is started with `--goal` and changes only when a person starts it with `--goals`.

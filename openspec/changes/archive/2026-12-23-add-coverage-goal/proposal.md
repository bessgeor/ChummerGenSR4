# Proposal

## Why

A step toward the character-model goal is accepted when no case notices a difference. The cases press few of the app's buttons, so a step, like the earlier split of `Core/` from the app, can break something without anything noticing. The cases should compare the app's behaviour with the released app first.

## What Changes

- `workflow/goals/coverage.json` is a goal of the cases. It says which share of the controls, actions, messages, character-model methods and saved test characters must be compared with the released app.
- A goal can name such a file in `after`. `character-model` does. Its stage first measures the coverage and takes no step while it is too little.
- Only a comparison counts: a capture that matches the released app's, an action that such a capture follows, a method that a matching case ran, a character saved alike.
- A new tool, `Parity.ModelReach`, makes a copy of the built app note which methods of `Core/` it runs.
- Each thread lists what is not covered, and what the measure leaves out and why, in `coverage.json`.
- While the goal is not met a thread's discovery takes 10 targets instead of 3, and the loop goes on as long as discovery finds something to try.

Area: tooling only (`parity/`, `workflow/`). This change does not touch the app. Evidence: unit tests, whole threads with stand-ins, and the instrumented library of the current source.

## Capabilities

### New Capabilities

- `coverage-goal`: how much the cases must compare before the source is restructured.

### Modified Capabilities

- `workflow-loop`: what the loop does while its goal waits for coverage.

## Impact

- `--goal character-model` takes no step until the coverage goal is met, which takes many threads.
- The first measurement runs every case once more, in the instrumented app. Later ones run only new cases, until the source changes.
- Without `--goal` nothing changes.

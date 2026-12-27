# Plan each step as a task with criteria and named tests

## Why

A step's plan says what to build and not how anyone sees that it is done. The only rule for tests is that their number may not shrink, so a step can swap a telling test for an empty one. And the plan is in a form of our own, while GSD Path is to become the engine that takes our tasks.

## What Changes

- **BREAKING** for judging, stricter: a plan names the goal's sentences it serves, acceptance criteria and the tests that show it. A step is refused while one of these tests is missing or fails.
- Tests that accepted steps named have to stay and pass under their names. The reviewer is told when a step alters one.
- A task is a task file of GSD Path 1.7.1. CI has GSD Path's own checker read one.
- The prompts of planner, challenger, developer and reviewer ask for this, as version `goal-v3`. The auditor's differs only in the version and the names of the goal's sentences.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: the task, its tests, and what a check refuses.

## Impact

- `workflow/src/goal/` and the new `ci/task-format.mjs`, which CI's job `typecheck` runs. GSD Path is fetched there and installed nowhere.
- The history of steps gets a field that an earlier program refuses, so loop and supervisor load it together.

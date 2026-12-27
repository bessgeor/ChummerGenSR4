# A goal is kept by a check of what its own sentences say

Origin: explicit

## Why

The person's rule: a goal defines how it is kept after completion, that is in place before the goal finishes, and the check proves the goal itself. A refactoring that takes Windows Forms out of the model is kept by a check that finds none in it. A coverage goal is kept by a full list of what to cover, a check that the visual testing tools declare a way to reach every item, and an implementation behind each declaration. A share of tested code keeps neither.

Today a coverage goal has no such check: its record says that everything was covered once, and a later change can add a button that no case reaches, or remove the case that reached one.

## What Changes

- **BREAKING** for judging, stricter: each sentence of a goal says what keeps it: the goal's measure, an earlier goal, or the declared ways of a coverage goal. A goal file without this is a setup error.
- A thread that meets a coverage goal writes, for every counted item, one stored case that reaches it. The goal is met only when these ways pass the check, and they are published with the goal's record.
- CI lists everything there is to cover from the source as it is and fails for an item without a way, and for a way that is no longer implemented.
- A test holds the capture tool to performing every kind of action a case can declare.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: what a goal file says about keeping the goal, and what CI checks.
- `coverage-goal`: the declared ways.

## Impact

- `workflow/src/coverage/`, `workflow/src/goal/`, the publication of a goal's record, both goal files. No new tool and nothing new on the machine that runs the harness. A coverage goal that was met before counts as not met, since its file changed.

# A goal that conflicts with a met one is blocked

## Why

CI refuses a change that breaks a met goal, but the step's developer hears of it only after everything else was checked and the step is merged into the loop's branch. And when a goal cannot be reached without breaking a met one, every new loop would try it again.

## What Changes

- A step's build is measured for every met goal, too. What it breaks goes back to the developer, like a failed test. This is the rule that CI holds every change to, applied earlier.
- A goal whose steps broke the same met goal in each of the three threads after which the loop gives up is `blocked`. The loop's decision names both goals and says that a person has to decide. With `--goals` the loop goes on with the next ready goal.
- A blocked goal is not taken again until a person changes one of the goals, deletes the record of the met one, or has the goal tried again.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: the check of a step, and the state `blocked`.
- `workflow-loop`: when a goal is blocked.

## Impact

- `workflow/src/goal/` and `workflow/src/loop-driver/`. No prompt changes. No goal is met yet, so nothing is measured twice today.
- Labels of goal jobs and `loop.json` can hold a value that an earlier program refuses, so loop and supervisor load it together.

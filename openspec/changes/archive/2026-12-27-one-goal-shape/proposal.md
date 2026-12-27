# Give every goal one shape with a named measure

## Why

The loop knows two goals, and each has a file of its own shape, read by its own code. The loop can't choose among goals, keep a met one or take a new kind of measure before they are files of one shape.

## What Changes

- Both goal files have the same fields: sentences with what proves each, the goal before it, a measure that names its tool, the way a step is taken, notes and a person's approval.
- The rule that a build is compared before the first step moves from the coverage goal to the goal that has to pass it.
- What is measured, the exceptions and every percentage stay as they are, and so does every prompt.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: the shape of a goal file.
- `coverage-goal`: its settings lie in the goal's measure.

## Impact

- `workflow/goals/`, `workflow/src/goal/goal-file.ts`, `workflow/src/coverage/`. A coverage goal met before is measured once more, since its file changed; stored runs are reused.

# Count hidden uses of Windows Forms and XML

## Why

The character-model goal measures 0 uses of Windows Forms, but it counts only what the code names. In ten planted models a control came in without being named: kept as `object`, called through `dynamic`, reached by reflection, or standing behind an interface. The measure missed all of them, and the real model does take tree nodes of the screen in through an interface.

## What Changes

- The measure also counts values taken in without their type, types and members chosen while running, and interfaces and base types of the model behind which the app does forbidden work.
- A goal file may allow an interface or base type by name with a reason. A person approves each.
- `character-model` allows the four interfaces through which the model only tells or asks the app something, and the base class of the app's searches. It doesn't allow the one of tree nodes.
- The prompts of the goal's jobs say what the new kinds mean, so they get a new version.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: the measure of a goal counts hidden uses, and the goal file names what is allowed.

## Impact

- `parity/src/Parity.ModelClosure`, `workflow/src/goal/`, `workflow/goals/character-model.json`. What is left of the goal grows by the hidden uses.

# Count hidden uses of Windows Forms and XML

## Why

The character-model goal measures 0 uses of Windows Forms, but it counts only what the code names. In ten planted models a control came in without being named: kept as `object`, called through `dynamic`, reached by reflection, or standing behind an interface. The measure missed all of them, and the real model does take tree nodes of the screen in through an interface.

## What Changes

- The measure also counts values taken in without their type, types and members chosen while running, and interfaces and base types of the model behind which the app does forbidden work.
- Nothing is excepted: George chose that over a list of five allowed types.
- The prompts of the goal's jobs say what the new kinds mean, so they get a new version.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: the measure of a goal counts hidden uses.

## Impact

- `parity/src/Parity.ModelClosure`, `workflow/src/goal/`, `workflow/goals/character-model.json`. What is left of the goal grows by the hidden uses.

# Add a small goal for GSD Path: improvements without XML

Origin: explicit

## Why

The harness can take a goal through GSD Path, but no real goal ever went that way. A fault in the engine should show on a small change. On December 28, 2026 George chose to run this one first.

## What Changes

- `workflow/goals/improvement-model.json`: `Chummer.Improvement` becomes plain data without XML. The measure `model-closure` counts 4 uses on it today, in its `Load` and `Save`, and the goal asks for none.
- The checks here accept a goal file that names the engine `gsd-path`, as bessgeor/harness does already.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: a goal's file may name its engine.

## Impact

- Process only: one goal file and one field of `workflow/src/goal/goal-file.ts`. The app does not change with this pull request.

# A goal says how it is kept, and is met only once that is in place

Origin: explicit

## Why

The person's rule: a goal must define how it is kept after completion, and this must be implemented before the goal finishes, preferably with quick tests that use no model and no window. Today a goal says only what proves it. CI measures a met goal again, but that shows forbidden code and not whether the app still behaves as before. The comparison of screens and saved characters, which shows that, runs only on a desktop and only in the loop.

## What Changes

- **BREAKING** for judging, stricter: each sentence of a goal that changes the source says what keeps it, CI's measure or quick tests. A goal kept by quick tests is met only when they run the share of methods its file asks for.
- Once no forbidden use is left, further steps add such tests. A single step is not refused for missing ones.
- CI holds every later change to that share, beside the measure.
- `character-model` keeps "The app behaves as before" by quick tests, with 100 %.
- Planner, challenger and auditor are told, as version `goal-v4` of the goal's prompts.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: when a goal is met and what a later change has to keep.

## Impact

- `parity/src/Parity.MethodList` (new), `workflow/src/goal/`, `workflow/goals/character-model.json`. Nothing new is installed on the machine that runs the harness.
- How a coverage goal is kept is the change that guards coverage by item.

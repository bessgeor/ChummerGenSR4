# Let the coverage goal only cover

## Why

A round of the coverage goal builds the app from the source, compares it with the original, fixes what differs and only then discovers. George wants that goal to cover quickly and leave every difference to the goal that waits for it (December 27).

## What Changes

- A thread whose goal waits for the coverage goal runs the original app alone: beside the original, its captures run a copy of it that notes which methods it runs. It builds no app, and it diagnoses and repairs nothing. It measures, discovers and concludes.
- Coverage counts what a case reaches in the original, when two runs of the original show the same.
- Methods and properties are counted in the original. The library is built only to list its members; those the original has too are counted, and `coverage.json` lists the others.
- Before its first step the waiting goal compares: the build must show the same in every case, save every test character alike, and run the members only it has.
- The coverage goal's file says what makes an item of each measure count and what it hands over.

The change touches the workflow's tooling, not the Chummer app. Fixture tests show the routing and the counting, and a run on Linux shows that the copy of the original can be made. What the copy shows on a desktop needs a live run.

## Capabilities

### New Capabilities

### Modified Capabilities

- `coverage-goal`: it is measured on the original alone, and what it hands over is compared before the next goal starts.
- `goal-stage`: a goal takes no step before the build does what the original did in every case.
- `interaction-discovery`: a thread that only covers discovers whatever its captures showed.

## Impact

- `workflow/goals/coverage.json`, `workflow/src/coverage/`, `goal/goal-service.ts`, `graph/`, `host-steps.ts`, `options/run-options.ts`. The capture tool does not change, so stored pictures of the original stay valid.

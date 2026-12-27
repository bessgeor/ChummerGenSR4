# Give the harness a settings file

## Why

Retros, which come next, need numbers for each kind of model job, chosen by a person: how many runs until a job looks back on itself. The local profile is the wrong place. It is made for one machine and never committed, so nobody could review the numbers and another machine would not have them.

## What Changes

- `workflow/harness.yaml` holds the settings that are the same on every machine, first the retro numbers: after 5, 10, 20 and 40 runs, then every 40, and every 200 for scenario jobs, which run about 156 times a day.
- `workflow/src/harness-settings.ts` reads and checks it.
- The loop cannot change the file, its reader or its test.

Nothing uses the numbers yet, so nothing behaves differently. This touches only the workflow's tooling, and tests show it; no live run is needed.

## Capabilities

### New Capabilities

- `harness-settings`: the committed settings of the harness, and who may change them.

### Modified Capabilities

## Impact

- New: `workflow/harness.yaml`, `workflow/src/harness-settings.ts`, `workflow/tests/harness-settings.test.ts`.
- `workflow/package.json` names the package `yaml` 2.9.1 (ISC), which the lock file already held for another package.
- `workflow/src/self/self-scope.ts` (an ability may not adjust the new test), `ci/plan.mjs` (what the reader reads), `AGENTS.md`.

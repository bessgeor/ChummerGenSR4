# Count the runs a retro can look back on

## Why

A retro is due after a number of runs (`workflow/harness.yaml`), but nothing says how many runs a kind of model job has. The number of stored records is not it: some runs were cut short by a usage limit, some belong to an earlier prompt, and what follows from the newest is not known yet.

## What Changes

- `npm run retro -- counts` lists for each kind of model job its runs, how many count toward its next retro, why the others don't, and when that retro is due. It runs no model and writes nothing.
- A run counts once everything that follows from it has ended.

Nothing starts a retro yet, and the loop does not use the counts. This touches only the workflow's tooling, and tests show it; no live run is needed.

## Capabilities

### New Capabilities

- `reflection`: how the harness looks back on the runs of its own model jobs.

### Modified Capabilities

## Impact

- New: `workflow/src/retro/`, `workflow/tests/retro-counts.test.ts`, the script `retro` in `package.json`.
- `AGENTS.md`.

# Let a model job look back on its runs

## Why

The harness knows when a kind of model job should look back on its runs, but nothing does it. What keeps going wrong is found only when a person reads logs: two such patterns in the work on the harness's own code cost dozens of runs before somebody saw them.

## What Changes

- `npm run retro -- run --job <kind>` starts one retro by hand: a new kind of model job, `retro`, reads the runs of a job kind since its last retro and what followed them.
- It answers with findings or with nothing. A finding names the runs that show it and why, says how far it holds, and goes to one of three exits: tuning, an eval case, or tooling debt.
- The findings are stored in `out/retro/<id>/retro.json`. Nothing acts on them yet, and the loop does not start retros yet.
- `npm run retro -- counts` counts from the last retro on.
- For trials, a retro can use another model, look only at runs before a time, and read other code.

No other job runs differently. This touches only the workflow's tooling and no part that judges.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: a job kind looks back on its runs.

## Impact

- New in `workflow/src/retro/`: `downstream.ts`, `run-table.ts`, `run-files.ts`, `retro-schemas.ts`, `retro-prompt.ts`, `retro-history.ts` and `retro-job.ts`. New test `workflow/tests/retro-job.test.ts`.
- The job kind `retro` in the agents and their settings, and the record subject `job-kind`. A program from before this change refuses such records, so all processes of a checkout load it before the first retro runs.
- `AGENTS.md`.

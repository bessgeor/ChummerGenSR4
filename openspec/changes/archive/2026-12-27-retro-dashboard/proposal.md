# Show costs and retros on the dashboard

## Why

What the model jobs cost, when each kind looks back on its runs and what its retros found is only printed by commands. The owner watches the loop on its dashboard and does not run commands.

## What Changes

- A third tab, "Costs and retros": costs by goal, block and job kind, of all time or the last days; for each job kind its runs, how many count and when its next retro is due; the latest retros with their findings and the runs that show them.

It reads what exists and starts nothing. This touches only the workflow's tooling; tests and a look at the page with made-up records show it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `loop-dashboard`: the page shows costs and retros.

## Impact

- New in `workflow/src/dashboard/`: `learning.ts`, `learning-view.ts`, `client/Learning.tsx`. `workflow/src/retro/cost-report.ts` holds the types of the costs, taken out of `costs.ts`.
- The dashboard's server, record cache, API client, page and styles; `dashboard.test.ts`; `AGENTS.md`.

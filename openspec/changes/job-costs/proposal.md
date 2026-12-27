# Add up what model jobs cost

## Why

Nobody can say what a kind of job, a fix or a goal costs. A cost is recorded only for jobs of the Claude CLI, jobs of the API have none although their tokens are recorded, and nothing adds costs up outside eval runs. A retro needs the cost to tell which runs are worth reading, and the owner asked for it by goal, job and block.

## What Changes

- `npm run retro -- costs [--days <n>]` adds up the costs of all stored model jobs at API prices: by job kind, by block of work (a discovery, the diagnosis or fix of a difference, a goal step, a change of the harness, an eval run) and by goal.
- Where a provider reports no cost, it is worked out from the tokens and a price list. The output says how much that is, and how many jobs have no known cost.
- Job records keep how many tokens were written to the cache, which cost more than other input.

No job runs differently, and what tunings, certificates and comparisons read of a cost stays as it is. This touches only the workflow's tooling, and tests show it; no live run is needed.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: what the harness's model jobs cost.

## Impact

- New: `costs.ts`, `job-cost.ts` and `run-goals.ts` in `workflow/src/retro/`, `workflow/src/agents/usage.ts`, `workflow/tests/retro-costs.test.ts`.
- The Claude adapters and the eval record, which get an optional count. A program from before this change refuses a record that has it, so all processes of a checkout load the change together.
- `workflow/package.json` gets the package `@pydantic/genai-prices` 0.4.1 (MIT, no dependencies). `AGENTS.md`.

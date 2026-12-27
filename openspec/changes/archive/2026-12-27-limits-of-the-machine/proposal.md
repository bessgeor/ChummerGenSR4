# Limits that every process of the machine shares

## Why

Goals that are ready at the same time will be worked on side by side, each by a loop in a folder of its own. The desktop lanes already belong to the machine, but the model pool counts only the processes of one folder, and the CPU pool only one process. Two loops would run twice the model jobs and builds that the profile allows.

## What Changes

- The places of the model pool and of the CPU pool are locks in the machine-wide folder, so all processes count together.
- `npm run discover` counts, too. It did not before.
- Work first gets its place and then waits for memory, so it looks at the memory that is free when it starts.

## Capabilities

### Modified Capabilities

- `parity-workflow`: the pools hold for the machine.

## Impact

`workflow/src/host/pool.ts`, `host/cpu-pool.ts`, the new `options/machine-limits.ts` and the places that compose the pools. No prompt, no measure and no record changes. An old process counts in the old folder, so loop and supervisor are restarted together.

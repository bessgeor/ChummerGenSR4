# Keep the repository's names in an adapter

## Why

The workflow knows by heart what is true only of this repository: the name of the app's executable, the folder of the original, the folders it is compiled from. These values lie in fourteen files, so nobody sees at a glance what ties the program to Chummer, and it could not work on another repository.

## What Changes

- `workflow/adapter.json` holds these values, and `workflow/src/adapter.ts` reads them once. The program takes them from there.
- Every value is the one the program used before, so nothing behaves differently. Prompts, the capture tools and the build script are not touched.
- The loop cannot change the adapter, neither by a repair nor by a proposal.

This touches only the workflow's tooling. Tests show the values and the loop's reach; no live run is needed for a change without behaviour.

## Capabilities

### New Capabilities

- `repository-adapter`: the file that holds what is true of the one repository the workflow works on.

### Modified Capabilities

## Impact

- `workflow/adapter.json`, `workflow/src/adapter.ts`, and the fourteen files of `workflow/src/` that held the values.
- `ci/plan.mjs` (what `adapter.ts` reads), `AGENTS.md`.

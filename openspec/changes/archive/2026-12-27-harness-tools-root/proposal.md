# Take the harness's tools from its own folder

## Why

The harness's own folder has a name, but the program still looks for its tools in the project's folder. With a project in another folder it would find none.

## What Changes

- The capture, compare and goal tools, the script that builds the app, the OpenSpec command line and the source a retro reads come from `harnessRoot`.
- `build-candidate.mjs` takes `--project <folder>`, the repository whose app it builds. Without it the script builds the app of the repository it lies in, as before.

Both roots are the same folder, so nothing behaves differently. This touches only the workflow's tooling, and tests show it; no live run is needed. The harness's work on its own code (`self/`), publishing and the choice of the project's folder follow.

## Capabilities

### New Capabilities

### Modified Capabilities

- `project-boundary`: where the tools come from.

## Impact

- `workflow/src/` (`paths.ts`, `host-steps.ts`, `compose-workflow.ts`, `steps/candidate-build.ts`, `repair/attempt-host.ts`, `goal/goal-host.ts`, `fixes/fix-archiver.ts`, `retro/retro-job.ts`), `parity/scripts/build-candidate.mjs`. Nothing in `parity/src/` changes, so no case is retaken.

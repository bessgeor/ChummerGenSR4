# Name the harness's own folder

## Why

The harness is to work on a repository other than the one it lies in. Today one root, `repositoryRoot`, stands for both, so no code says which of the two it means. Other changes are being written in the same files, and each new path makes the later split larger.

## What Changes

- `workflow/src/harness-root.ts` names the folder the harness itself lies in, and the workflow's paths carry it as `harnessRoot`.
- `repositoryRoot` keeps its name and means the project: the app's source, cases, goals and the output of runs.
- The loop cannot change the new file or its test.

Nothing reads the new root yet and both are the same folder, so nothing behaves differently. The readers of the harness's own files follow in later changes. This touches only the workflow's tooling, and tests show it; no live run is needed.

## Capabilities

### New Capabilities

- `project-boundary`: what belongs to the harness and what to the project it works on.

### Modified Capabilities

## Impact

- New: `workflow/src/harness-root.ts`, `workflow/tests/harness-root.test.ts`.
- `workflow/src/paths.ts`, `workflow/src/self/self-scope.ts` (an ability may not adjust the new test), `ci/plan.mjs` (what the new file reads), `AGENTS.md`.

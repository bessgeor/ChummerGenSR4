# Let the harness work on a project in another folder

## Why

The harness's own folder and its tools no longer depend on the project's folder, but every command still takes the project to be the repository its program lies in. Nobody can point it at another one.

## What Changes

- The environment variable `HARNESS_PROJECT` names the project's folder. Without it the project is the harness's own folder, as before.
- Every command takes the project's folder from one place, and the adapter is read there.
- A wrong folder, or one without an adapter, is a setup error with exit status 3.
- `--self-repair` refuses a project in another folder, since it would push the harness's changes to the project's repository. A later change gives it the harness's.

Without the variable nothing behaves differently, but for an unreadable adapter: it now ends a command with status 3 and one line, where Node ended it with 1 and a stack trace. This touches only the workflow's tooling, and tests show it; no live run is needed.

## Capabilities

### New Capabilities

### Modified Capabilities

- `project-boundary`: how the project is chosen, and that the loop cannot change it.

## Impact

- New: `workflow/src/project-root.ts`, `workflow/src/host/setup-exit.ts`, `workflow/tests/project-root.test.ts`.
- `workflow/src/adapter.ts`, the entry points of the commands, `workflow/src/self/self-scope.ts`, `ci/plan.mjs`, `AGENTS.md`.

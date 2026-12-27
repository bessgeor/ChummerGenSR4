# Publish each change to the repository it belongs to

## Why

The harness can work on a project in another folder, but the loop still publishes everything from the project's folder. So `--self-repair` is refused there: a repair of the harness would go to the project's repository.

## What Changes

- Repairs, proposals and abilities are made from the harness's repository, published there and taken into its checkout. Fixes, goal steps, tunings and cases still go to the project's.
- `--self-repair` works for a project in another folder.
- The trial of an ability builds the app from the project's checked-out commit when the harness's repository does not hold it.
- The tests of a change run without `HARNESS_PROJECT`, so that they read their own source tree, as in CI.

While both are one folder, only the last point can make a difference, and only when the variable is set. No prompt changes, and nothing in `parity/src/`.

## Capabilities

### New Capabilities

### Modified Capabilities

- `project-boundary`: each change goes to the repository of its side, and self-repair is no longer refused for another project.

## Impact

- `workflow/src/self/program-repository.ts` (new), `workflow/src/loop-driver/` (`app-source.ts` new, `loop-main.ts`, `host-trial.ts`), `workflow/src/self/self-checks.ts`, tests, `AGENTS.md`.

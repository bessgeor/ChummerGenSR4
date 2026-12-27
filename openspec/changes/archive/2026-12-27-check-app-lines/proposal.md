# Keep the app's code out of the harness

## Why

The app is under the GNU GPL v3 and the harness is not. The GPL follows copied code, and some of the workflow's tests held samples with lines of the app. Nothing stopped the next one.

## What Changes

- `ci/app-lines.mjs` fails when a file of the harness holds a line of the app's code. CI runs it as a job of its own.
- The 49 lines it found, in five test files, are replaced with made-up ones. The names of controls that several tests share change with them.
- Exceptions are a list with reasons. It starts with the benchmark, which stays with the app, and the two mixed test projects, until they are split.

This touches only the tooling's tests and CI. The check's own tests and the renamed tests are the evidence; no live run is needed.

## Capabilities

### New Capabilities

### Modified Capabilities

- `development-process`: the harness holds no line of the app's code, and CI checks it.

## Impact

- `ci/app-lines.mjs`, its exceptions and tests, `ci/plan.mjs`, `.github/workflows/ci.yml`, `AGENTS.md`, and samples and control names in 24 files of `workflow/tests/`. No prompt and no file of `workflow/src/` or `parity/src/` changes.

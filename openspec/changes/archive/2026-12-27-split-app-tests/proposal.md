# Split the app's tests from the harness's

## Why

`Parity.Tests` and `Parity.Hosted.Tests` hold tests of the capture tools and tests of the app's own code, and compile files of the app in. The app is under the GPL and the harness is not, so the harness's tests may not link the app.

## What Changes

- The 12 test classes of the app's code and their fakes move to `tests/Chummer.Tests` and `tests/Chummer.Hosted.Tests`, beside the app. The names of the classes and tests stay; only their namespaces change.
- The two projects in `parity/tests/` keep the tests of the tools and no longer use `Core/` or files of `Chummer/`.
- The check for the app's lines also fails when a project under `parity/` links the app or its tests, and its two exceptions for the mixed projects are gone.
- CI and the goal `character-model` run both new projects besides the two old ones. A step toward the goal may change the app's tests in their new place, and no longer the tools' tests.

This touches the tests, their projects, CI and the goal's file. No test is removed, and nothing in `parity/src/` or `workflow/src/` changes, so no case is retaken.

## Capabilities

### New Capabilities

### Modified Capabilities

- `development-process`: the app's tests stand apart from the harness's, and the check covers links to the app.

## Impact

- New `tests/`, `parity/tests/`, `ci/`, `.github/workflows/ci.yml`, `package.json` (`npm run app:test`), `workflow/goals/character-model.json`, `AGENTS.md`.

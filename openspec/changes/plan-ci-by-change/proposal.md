# Proposal

## Why

Every push to a pull request runs the whole CI job twice, once for the push and once for the pull request, and each run takes 9 to 14 minutes, of which the workflow tests are 8 to 12, whatever the change touches. An older run goes on after a newer push. At the same time several checks that `AGENTS.md` asks for never run on CI: `contracts:test`, `openspec:validate`, `fixes:validate`, the C# tests and a build of the app itself.

## What Changes

- **A plan job** reads which files a change touches and decides which jobs and which workflow test files run. A test file runs when a file it can reach changed. A change the planner cannot place runs everything.
- **Separate jobs run side by side**: type check, contracts, specs, workflow tests (spread over up to four Windows machines) and the .NET build and tests with the app. The jobs that need no Windows run on Linux.
- **A `gate` job** is the one check a merge needs. It passes only when every planned job passed and every other job was skipped as planned.
- **Coverage** of the workflow tests is reported in the run's summary. A result is stored with a key of the files it was made from, so a test that did not run counts with its last result only while those files are unchanged.
- **Runs**: pull requests, pushes to `master`, twice a week in full, and by hand. A newer push cancels the older run. The label `skip-ci` plans nothing for a pull request; the push to `master` after the merge plans it again.
- **Hardening**: actions are pinned to commits, the token can only read, checkouts keep no credentials and every job has a time limit.

**BREAKING** for contributors: a push to a branch without a pull request no longer runs CI.

Area: only tooling and process. Evidence: the planner's tests, the workflow suite run through the new runner, and the CI runs of this change's pull request.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `development-process`: what continuous integration runs, when, and which check a merge needs.

## Impact

- New: `ci/plan.mjs`, `ci/run-tests.mjs`, `ci/coverage.mjs`, `ci/gate.mjs`, `ci/test/`.
- Edited: `.github/workflows/ci.yml`, `package.json` (script `ci:test`), `AGENTS.md`.

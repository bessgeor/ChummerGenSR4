# Proposal

Origin: explicit

## Why

The harness moves to a repository of its own. There its checks have to pass without Chummer, and Chummer's have to fetch the harness. Today every job reads one checkout with both, so nothing shows whether either works alone. This is step 7 of the plan "Free the harness from the GPL", the last one before the move.

## What Changes

- The harness's jobs run in a checkout from which the project's files are deleted, for the sample project of its tests.
- The project's jobs have two folders side by side: the project, and the harness at the commit `HARNESS_COMMIT` names. While both are one repository it is the commit under test, so a pull request is still judged by its own code.
- The job `dotnet` becomes `tools` (the tests of the parity tools) and `app` (the build, the app's tests, the met goals, the coverage share). The fixes' validation moves from `specs` to `records`. The workflow tests that read the project get a job of their own.
- The planner tells the side of a test file from what it reads, so there is no list to keep. A change of the app alone no longer runs the tools' own tests: they run without the app's files, so the app cannot change what they say.

Area: process and tooling (`.github`, `ci/`, `workflow/tests`). Evidence: a rehearsal with two folders, and the pull request's own CI, which runs everything.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-boundary`: CI checks each side with its own files, and the sample project equals the project.
- `development-process`: which jobs run, and which tests a change of the app runs.

## Impact

- `gate` stays the one check of a merge. No check is dropped and none gets more forgiving.
- One more Windows machine for a change that affects both sides.
- Nothing to load on the PC: no file under `workflow/src` changes.

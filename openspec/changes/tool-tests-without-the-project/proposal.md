# Proposal

Origin: explicit

## Why

The tests of the capture and compare tools read Chummer's executable, its support files, its case files and its characters. In a repository of the harness's own none of them is there.

## What Changes

- `SampleProject` in `parity/tests/Parity.Tests` makes a small project in a temporary folder: an original that is a text file, the files beside it, one character and one case file. The tests of staging, of the case file's rules and of a run's start use it.
- What is asked of Chummer itself moves to `ProjectTests`, marked `Side=project`: the pinned executable passes the guard, its files and every character can be staged, both case files load as before, and no character links another file.
- The tests find the project by `HARNESS_PROJECT`, as the workflow does.
- That includes expand in order is now checked on a small file as well as on Chummer's.

Area: tooling only (`parity/tests`). No test is removed and `parity/src` is untouched, so no case is taken again.

Evidence: the whole test project passes on Windows in the pull request's CI. That the unmarked tests pass without the project is shown when CI gets its two sides.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: the tests alone change.

## Impact

- None on the running program and the tools.

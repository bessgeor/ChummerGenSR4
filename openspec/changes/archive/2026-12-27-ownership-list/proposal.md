# List whose every file is

## Why

The harness is to move to a repository of its own, away from the app. Until now whose a file is stood nowhere, so each new folder could end up on the wrong side unnoticed, and nobody could say what the move would take along.

## What Changes

- `ci/ownership.json` puts every tracked file on the harness's or the project's side, by folder.
- A test fails for a file on neither side or on both, and for an entry that covers nothing.

It changes only CI's scripts. Nothing the harness runs reads the list, so nothing behaves differently; tests show it, and no live run is needed.

## Capabilities

### New Capabilities

### Modified Capabilities

- `project-boundary`: every tracked file is on one side.

## Impact

- New: `ci/ownership.json`, `ci/ownership.mjs`, `ci/test/ownership.test.mjs`.
- `AGENTS.md`.

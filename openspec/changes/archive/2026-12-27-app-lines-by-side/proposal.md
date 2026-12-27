# Look for the app's lines in every file of the harness

## Why

The check that keeps the app's GPL code out of the harness has a list of folders of its own. It leaves out the specs, the change records and the guides, which move with the harness too and can quote code.

## What Changes

- `ci/app-lines.mjs` looks through every file on the harness's side of `ci/ownership.json`.
- The one exception, the benchmark, is no longer needed: it is on the project's side. The list of exceptions is empty.
- CI runs the check when one of the added folders changes.

This touches only CI. No file of the harness holds such a line today, so nothing else changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `development-process`: which files the check looks through.

## Impact

- `ci/app-lines.mjs`, `ci/app-lines-exceptions.json`, `ci/plan.mjs`, their tests, `AGENTS.md`.

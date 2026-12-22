# Proposal

## Why

Another program on the PC that brings its window to the front fails the capture of whichever case is running. Three of the first 65 cases of a run failed that way, and such a run ends as an execution failure although the app did nothing wrong.

## What Changes

- A side that could not get the foreground while no window of the app held it runs again like one that a moved pointer stopped, at most three times in all, and the summary lists it. When a window of the app held the foreground, the failure stands.

Area: tooling only (`parity/`, `contracts/`). Evidence: unit tests of both cases.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `visual-parity-capture`: which failures repeat a side.

## Impact

- No format or dependency changes.

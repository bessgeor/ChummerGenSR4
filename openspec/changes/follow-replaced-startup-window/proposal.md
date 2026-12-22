# Proposal

## Why

The app can replace its main window while it loads. The runner kept trying to activate the window it had found before, so the side failed at startup with a window that no longer existed, although the app was running. One of 181 sides of a live run ended that way, and such a run ends as an execution failure.

## What Changes

- Every attempt to activate the app's window looks that window up again, so an attempt after a replacement uses the new window. At startup the new window is maximized as well.
- An app that exited, or that shows no window for 10 s, still fails the side.

Area: tooling only (`parity/`). Evidence: unit tests of the attempts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `visual-parity-capture`: which window the activation attempts apply to.

## Impact

- No format or dependency changes.

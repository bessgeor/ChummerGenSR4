# Keep what a revision wrote

## Why

The third revision of pull request 143 passed its trial in both real apps and all but one of its window tests, a different one in each round, for reasons of the machine's screen: another window lay over the test's, and a window's bounds were read at a wrong moment. A window test had to pass on that machine, so after six rounds the work was dropped and nothing was pushed, though it repaired what CI had refused. The next revision would have started over.

## What Changes

- Window tests that fail on the loop's machine send a change back at most twice. After that it is pushed, the pull request names them, and CI settles it.
- A revision goes on from what the last one left unpushed, and is told why that was not pushed.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: failing window tests on the loop's machine no longer end a change, and unfinished revisions are gone on from.

## Impact

- `workflow/src/self/`.

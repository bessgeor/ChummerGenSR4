# Keep what a cut-off revision still had open

## Why

On December 27 a round failed, the loop ended and with it a revision of pull request 143 that ran beside it, after 42 minutes. Its committed rounds stay on its work branch and the next revision goes on from them, but it is only told "it was interrupted". That one window test still failed, and how, is lost, so the next one pays for a review, a build and a trial to learn it again.

## What Changes

- A revision records what each round left open. The next one is told.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: what was open survives the end of a revision.

## Impact

- `workflow/src/self/` and `out/self/abilities.json`, whose revisions get the optional field `open`.

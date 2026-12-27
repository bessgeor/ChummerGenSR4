# Tell each round of a change what is still open

## Why

A revision of pull request 143 used up its six rounds without a commit. Each round is a new job that remembers nothing, and it was told only what the round before did not pass. After the first round it no longer knew what the review of the pull request asked for. It also never learned the size of its change, which had 57 of 2,500 lines left, and guessed it, since it runs no command. Rounds went into trimming, and into tests that the trimming had merged. Its trial stayed at one hover on a label, though the review asked for trees.

## What Changes

- Every round is told what the pull request asks for and what earlier rounds left open, besides what did not pass last.
- Every round is told the exact size of its change, what is left, and its largest files.
- Every round is given the last trial, and told that a trial may use the ability several times.
- When a test fails only in CI and nothing at hand shows why, a revision may let the test report more, so that CI shows it to the next one. The review accepts that as an answer.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: what the job that writes a change knows in each round.

## Impact

- `workflow/src/self/`.

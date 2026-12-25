# Let the loop revise its open proposals

## Why

The loop's first ability of its own, pull request 143, failed one window test in CI. Those tests run only in CI, so the loop could not have seen it before, and it did not look afterwards: the proposal stayed red until somebody closed it, and the next try would have started from nothing. The owner expects the loop to do this itself.

## What Changes

- While a proposal of an ability is open, the loop looks at CI's result and at what members of the repository write under it, and revises the change for either, in the same pull request.
- A revision goes through the same rules, review, checks and trial, and may not take a test of the proposal away.
- The generated contracts are committed with the line ends git holds. The first proposal showed 4,300 changed lines that were not changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: open proposals of abilities are revised.

## Impact

- `workflow/src/self/`, `workflow/src/publication/pull-request-host.ts`.
- It works for a proposal that is open already, once the loop was stopped and started again with this change.

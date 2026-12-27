# Give each cluster its own answer in the fake narrow check

## Why

CI on `master` failed at 70763ec in one workflow test, "a next attempt refused at the run budget keeps the rejection it followed". The tests' fake host holds one scripted answer for every cluster, set by the last repair job that ran. On a busy machine the second cluster's job runs before the first cluster's check, so that check gets the second cluster's answer and passes. The first cluster then counts as fixed, and the test fails with nothing wrong in the code it tests.

## What Changes

- The tests of the loop's graph keep the scripted answer by cluster, and the fake host finds it by the check's label.

What the tests assert stays the same, and no workflow code changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None (only tests change).

## Impact

- `workflow/tests/repair-fixtures.ts`, `workflow/tests/loop-graph.test.ts`.

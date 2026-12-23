# Repair the loop's own code

## Why

When the loop's own code fails, the loop stops until a person finds the cause, changes the code and starts it again. In December eleven pull requests did only that. The loop already publishes its fixes of the app, its test cases and its tunings itself; its code is the last thing it cannot change.

## What Changes

- `npm run loop -- --self-repair --pull-requests` runs the loop in a process of its own and looks at each failure that stops it.
- It takes a newer program from the default branch when there is one. Else a model finds the cause, another writes the smallest repair with a new test, a third reviews it, and a program checks that the test fails without the repair and passes with it.
- The repair becomes a pull request, merged once CI passed. The loop then runs on with the merged code.
- What judges the loop's work stays out of its reach: grading, tuning, the checks of repairs, comparisons, coverage, goals, publishing, CI, the parity tools, existing tests and this module.

## Capabilities

### New Capabilities

- `self-repair`: how the loop repairs its own code after a failure, and what it may not change.

### Modified Capabilities

## Impact

- New: `workflow/src/self/`, `workflow/src/loop-driver/supervise-loop.ts`, job kinds `self-plan`, `self-dev` and `self-review`.
- Without `--self-repair` nothing changes.

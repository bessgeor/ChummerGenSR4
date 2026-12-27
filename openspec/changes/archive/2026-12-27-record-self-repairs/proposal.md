# Record the harness's own repairs as OpenSpec changes

Origin: explicit

## Why

The harness repairs its own code and merges the repair itself. The OpenSpec log says nothing of it, so the log tells only half of how the harness changed.

## What Changes

- The commit of a repair the loop merges itself also holds an archived OpenSpec change, marked `Origin: evolution`.
- The program writes it from what it knows: the cause, the plan, the files, the review and the checks. No model job writes it.
- The pinned OpenSpec CLI creates, validates and archives it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: the record of a repair.
- `development-process`: which of the loop's pull requests need no change.

## Impact

- The harness: `workflow/src/self/` and the archiver of fix changes, whose steps it shares.
- Proposals and abilities stay without a change until the next step, which also writes text for the specs.
- Evidence: tests of a whole repair with the real CLI and git, and stand-ins for models and GitHub.

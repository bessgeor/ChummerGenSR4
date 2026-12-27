# Tell a patch that was never judged from a wrong one

## Why

A next repair attempt is told not to repeat a rejected patch. An attempt whose time ran out before its patch was built or compared counts as rejected, too. So the next job is told to avoid what may be the right change.

## What Changes

- The prompt says that a patch rejected at stage `deadline` was not judged and may be used again.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-fixing-loop`: what a next attempt is told about earlier ones.
- `isolated-repair`: the version of the repair prompt.

## Impact

- `workflow/src/repair/`.

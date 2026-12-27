# Self-repair and abilities on the shared develop and review block

## Why

Work on the program, a self-repair or a new ability, holds the third copy of the rounds in which a developer writes a change and others send it back. The fix loop and the goal loop share one block already. A fix of the rounds still has to be made twice.

## What Changes

- The rounds of work on the program come from the shared block.
- The block learns to keep several findings open at once, which this work needs, as its developer remembers nothing of earlier rounds. A loop says whether it wants that; the fix loop and the goal loop do not.
- Nothing else changes: the same jobs run with the same prompts, records and results.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: the rounds come from the shared block, with their rules stated.

## Impact

- `workflow/src/self/self-work.ts`, `workflow/src/repair/develop-review.ts`, a new `workflow/src/repair/open-findings.ts`, `AGENTS.md`.

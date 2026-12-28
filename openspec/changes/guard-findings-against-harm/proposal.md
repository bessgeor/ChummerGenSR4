# Name what a finding's fix must not make worse

Origin: explicit

## Why

A finding's success is one number with a target. A change can reach it by spoiling something else: carrying old verdicts over makes ranking cheaper, and could leave fewer subjects for discovery. The one number would then call the finding solved.

## What Changes

- Every finding also names a guard: a second number over the same table that must not get worse, with a limit.
- The program works out its value today and refuses a guard that could not show harm.
- A finding is solved only while its target is reached and its limit holds over the same later rows. When the limit is broken, the next retro, the next try at a tool and `npm run retro -- findings` read what got worse.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: a finding's measure has a guard, and later rows are held against both.

## Impact

- `workflow/src/retro/`. The prompt is `retro-v5`, so the counts toward the next retro of the retro job itself start anew.
- `retro.json` becomes version 4. Versions 1 to 3 are still read; their findings have no guard. A program from before this change refuses version 4, so the loop, its supervisor and the dashboard load it together.
- `AGENTS.md`.

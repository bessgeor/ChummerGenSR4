# Measure whether a finding was solved

Origin: explicit

## Why

A retro says what went wrong and where it goes, but nothing says how anyone would know that it was solved. Merged code would then count as success even when the same problem comes back in the next runs.

## What Changes

- Every finding names a number over the retro's table and a target for it.
- The program works out today's value itself. It refuses an answer whose number does not show the problem.
- Later runs or tasks decide whether the target is reached. Nothing else marks a finding as solved.
- The next retro of the same kind reads where each earlier finding stands.
- `npm run retro -- findings` lists all findings with their numbers, and the dashboard shows the measure of each.

Nothing acts on findings yet, and no part that judges changes to the app is touched.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: a finding has a measure of success, which later runs are held against.

## Impact

- New `workflow/src/retro/success.ts` and `workflow/tests/retro-success.test.ts`. The prompt is `retro-v4`.
- `retro.json` becomes version 3. Versions 1 and 2 are still read; their findings have no measure. A program from before this change refuses version 3, so the loop, its supervisor and the dashboard load it together.
- `AGENTS.md`.

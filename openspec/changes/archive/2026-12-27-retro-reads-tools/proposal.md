# Let a retro read the code of the tools

## Why

A retro reads the program in `workflow/src/`, but not the capture and comparison tools in `parity/src/`. A retro of 13 repairs named differences that only the clock causes, and proposed to show a fixed time during captures. The capture tool has done that for days. The cause was real when the jobs ran, but the retro could not see that it is gone.

## What Changes

- A retro may also read `parity/src/`.
- Its prompt says that the runs may be older than the code, and that what the code has since solved is no finding.
- A trial with `--source` still reads only the folder it is given.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: a retro is held against the code as it is now.

## Impact

- `workflow/src/retro/retro-job.ts`, `retro-prompt.ts` (version `retro-v2`), `workflow/tests/retro-job.test.ts`, `AGENTS.md`.

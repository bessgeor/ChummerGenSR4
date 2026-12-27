# Let the loop start the retros that are due

## Why

A retro runs only when a person starts it by hand. A trial on the runs from before two known fixes showed what one is worth: all eight retros named, without a hint, one of the two problems, and the causes they named are in the code. None named the other problem.

## What Changes

- While a thread of the loop runs, the supervisor starts a retro that is due, beside the thread. Work on an ability goes first, and writing scenarios ahead comes after it.
- One retro runs at a time. The limits that hold for the other work beside a thread hold for it.
- When several job kinds are due, the one goes first that never had a retro or had its last one the longest ago.
- A retro that ended without a valid answer is not tried again for that job kind for a day, as each try is paid for.
- Retros run on Claude Opus instead of Claude Fable. In the trial both named the same main causes, Opus in about a third of the time and at half the price of a token.

Nothing acts on the findings yet. This touches only the workflow's tooling and no part that judges.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: the loop starts due retros.
- `interaction-discovery`: scenarios are written ahead when no retro is due either.

## Impact

- New: `workflow/src/retro/due-retro.ts`, `workflow/src/loop-driver/host-retro.ts`, `workflow/tests/due-retro.test.ts`.
- `loop-main.ts`, `host-ahead.ts`, `sqlite-store.ts`, `agent-settings.ts` and `AGENTS.md`.

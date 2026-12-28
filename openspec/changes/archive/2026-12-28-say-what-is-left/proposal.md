# Say which findings the loop leaves to a person

Origin: explicit

## Why

The loop builds a missing tool only for a goal that is still worked on. Its first retros of hypotheses and repairs read runs from before goals existed, so nothing is ever built for their findings, and no command says so. They look as if they were waiting their turn.

## What Changes

- `npm run retro -- findings` says, for a finding of kind tooling debt that the loop will not build for, that it is left to a person and why.
- The help of `npm run retro` no longer says that nothing acts on findings.

What the loop builds stays the same.

## Capabilities

### New Capabilities

### Modified Capabilities

- `reflection`: findings left to a person are named.

## Impact

- `workflow/src/retro/due-tool.ts`, `retro-commands.ts`, `retro-main.ts`, their tests, and `AGENTS.md`.

# Apply a patch beside the fixes accepted before it

Origin: explicit

## Why

A patch that passed its own check is refused at stage `apply` when a fix promoted earlier in the thread changed the same file, even at the other end of it. No attempt follows that stage, so a correct patch is lost for a reason that has nothing to do with it. Chummer's windows are files of thousands of lines, so two repairs of one window meet often.

## What Changes

- The patch is merged onto the accepted source by git, as a pull request would be. It is refused only when both changed the same lines, or when the accepted source already holds it.
- Everything after that stays: the merged source is built and compared with the released app in all four levels.

## Capabilities

### New Capabilities

### Modified Capabilities

- `deterministic-widening`: when a patch applies.

## Impact

- `workflow/src/widening/`, `workflow/src/git/`.

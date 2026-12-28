# An ability's trial shows that the coverage counts it

Origin: explicit

## Why

An ability exists to bring items of the coverage goal into reach. Its trial only showed that the capture tool does
something visible in both apps. The first ability for context menus passed it, was approved and was proposed, although the
real apps give a shown menu's window no name and the coverage tells menus by that name: no case would ever have counted
one. The trial recorded no UI trees, so nothing could show it.

## What Changes

- The trial records the UI trees of its run.
- After it passed, the changed program measures the coverage of that run. At least one of the items the ability was
  planned for has to count as covered, or the change goes back to its developer.
- The pull request and the record say how many planned items the trial covers.

## Impact

- Affected spec: `self-repair`.
- `workflow/src/self/`, `workflow/src/loop-driver/count-trial.ts`. No case, no stored picture and no measure changes.
- Stricter: nothing passes that was refused before.

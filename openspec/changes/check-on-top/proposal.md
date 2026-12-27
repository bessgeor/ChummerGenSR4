# A fix is checked on top of what was merged meanwhile

## Why

With goals side by side, two loops merge into one branch. CI checks a step on the default branch as it was when the check started. A step of another goal that is merged meanwhile was never built, measured or tested together with it. Each can be right and both together wrong.

## What Changes

- Before a merge the loop looks whether the source or the goals changed on the default branch since CI's check. If so, it brings the pull request on top and waits for CI again.
- The loops of a machine merge one at a time.

## Capabilities

### Modified Capabilities

- `workflow-loop`: what a fix must have passed before it is merged.

## Impact

This changes what judges, stricter: George decides before the merge. `fix-publication.ts`, `merge-once-passed.ts`, `options/machine-limits.ts`. A second check takes CI about four minutes and happens only after a change to the source.

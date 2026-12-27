# Tell a developer job why its trial failed

## Why

A job that writes an ability gets back what its trial in the real app did not pass. When an action failed, it was told only a code with the case and the side, such as `failure:build-a/canonical`. The run's `coverage.json` also holds the action, the kind of failure and the capture tool's reason, which the discovery's jobs do get. Without them the job has to guess, and each guess costs a round with a review and a trial on the desktop.

## What Changes

- A failed trial is told with each side's failed actions, their place in the trial and the tool's reasons, a failed start, and how many actions did not run.
- What passes as a trial stays the same.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: what a round is told of a failed trial.

## Impact

- `workflow/src/self/ability-trial.ts`; the text for a side's failures in `workflow/src/discovery/proof.ts` becomes a function that both use.

# No next attempt after an answer that no patch helps

## Why

A retro of 13 repair jobs found that a job which answered `no_patch` was asked again. The next attempt starts from the same source with the same context, hypothesis and check. All it learns is that the last job found nothing. It costs a model job and brings nothing new.

## What Changes

- A cluster gets no next attempt when every try of its latest attempt ended with `no_patch`. Its disposition and reason stay what they were after the last attempt.
- An attempt in which one try made a patch, and one whose plan had a subtask without a patch, are followed as before.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-fixing-loop`: which rejected attempts are followed.

## Impact

- `workflow/src/loop/retry.ts`, `workflow/src/repair/cluster-repair.ts`.

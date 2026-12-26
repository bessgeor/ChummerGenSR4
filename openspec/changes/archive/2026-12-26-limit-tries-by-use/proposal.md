# Limit the loop's own tries by the use of the subscription

## Why

The loop starts at most three tries for a missing ability and three revisions of a proposal within a day. That saves the subscription, also on days on which most of it stays unused: a repair of an open proposal then waits for the next day.

## What Changes

- The daily limits apply only while more than 60% of a week of the Claude subscription is used, or when that cannot be read.
- What stops a repetition stays: three tries a week for the same items, four revisions in a row for CI alone, and a comment after a revision that changed nothing.
- New: after three planned tries, or three revisions of the same commit, that the machine ended within a day the next waits.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: the daily limits of abilities and their revisions depend on the use of the subscription.

## Impact

- `workflow/src/self/`, `workflow/src/loop-driver/loop-main.ts`.

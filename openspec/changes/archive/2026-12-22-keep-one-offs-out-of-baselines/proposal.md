# Proposal

## Why

A retake can clear a row that differs because it shows only what the accepted source shows there already. That retake row is outside the threshold, and only rows within it became baselines after a promotion. The baseline for the capture was then the level's row with the one-off, and the next patch, which showed just the old difference, was rejected as `changed` in the level and in every retake.

## What Changes

- Each `not-reproduced` finding names the retake that cleared it, and after a promotion that retake's row is the capture's baseline. No other row of a retake is one.

Area: tooling only (the `workflow/` workspace). Evidence: a graph test with two promotions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deterministic-widening`: the baseline after a promotion.

## Impact

- A thread that promoted an attempt with the earlier rule has no such rows and uses its level runs.
- No dependency changes.

# Accept a tuning only on a clear gain

## Why

An automatic tuning goes live when its guidance did not do worse on at most 12 test items. In a simulation (50% of items right, items of mixed difficulty, 6,000 tries) guidance that changes nothing went live in 30% of tries, and guidance that is 10 points worse in 11%. The harness would then keep noise and tune on from it.

## What Changes

- A candidate must gain on the test items, by more than the standard error of that gain.
- The hypothesis prompt's tuning gets the rule and the least number of 8 items that the other kinds have.
- Datasets grow to 24 items in each partition, except for `rank`, whose jobs take many times as long.

This touches the tooling only and makes a check stricter. Tests show it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `bounded-self-tuning`: when an automatic tuning activates, and how large its dataset is.

## Impact

- `workflow/src/tuning/`.

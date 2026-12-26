# Write the running thread's scenarios ahead

## Why

A thread's discovery asks the models for scenarios only after all its captures, and those can wait for hours for the screen. The screen then waits again, for the models. The scenarios depend on nothing the captures of an unchanged source would tell anew: the thread before left its inventory and registered its proofs.

## What Changes

- While a thread runs, the supervisor writes the rank and the scenarios of its discovery ahead, from the inventory of the thread before. It is the second kind of work beside a thread, after abilities, under the same limits.
- The thread's discovery takes these answers instead of asking again, checks them against its own targets and runs them.

## Capabilities

### New Capabilities

### Modified Capabilities

- `interaction-discovery`: a discovery can be written ahead.

## Impact

- `workflow/src/discovery/`, `workflow/src/loop-driver/`.
- The supervisor loads it, so the loop has to be stopped and resumed once.

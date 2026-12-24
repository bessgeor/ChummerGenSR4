# Let the loop build the abilities it lacks

## Why

The loop's goal is to compare everything the app does, and part of what is left no case can reach, because the tools lack an ability for it. Until now a person had to notice that and write the ability. The owner decided on 24 December: the loop does it itself when it misses coverage.

## What Changes

- Between two threads, and when it has nothing else to do, the loop looks at what its last thread's coverage says is out of its cases' reach. It finds the missing ability itself, writes it with tests, tries it on both real apps and opens a pull request.
- Such a pull request is always a proposal: an ability changes what counts as compared, so the loop never merges it.
- An open proposal no longer stops the loop. It goes on with its other work, and waits only when it has none or when the failure behind the proposal comes back.
- What a member of the repository writes on a closed proposal is told to the next try.
- A change for an ability reaches the contracts, and the existing tests that say the ability does not exist; a program refuses one that takes a test case or an assertion away.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: abilities, and going on while a proposal is open.

## Impact

- `workflow/src/self/`, `workflow/src/loop-driver/`, `workflow/src/publication/pull-request-host.ts`, CI's job `proposal`.
- It does nothing until `coverage.json` lists `outOfReach`, which another change adds.

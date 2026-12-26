# Run an ability's window tests on the loop's machine

## Why

The loop learned how the window tests of its proposals end only from CI, after pushing. Pull request 143 failed three of them twice, and each revision was a guess: the loop could not see that trees show their tooltips in the real apps but not in the test's window.

## What Changes

- The window tests a change adds run on the loop's machine after its trial, and what fails goes back to the developer before anything is pushed.
- A revision starts with a run of the open proposal's window tests there, and the developer is told how they ended beside what CI said.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: window tests of an ability run on the loop's desktop lanes.

## Impact

- `workflow/src/self/`, `workflow/src/loop-driver/host-trial.ts`, `workflow/src/goal/goal-host.ts`.

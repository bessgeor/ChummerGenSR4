# Serve the dashboard with the loop

## Why

`npm run dashboard` is a command of its own, so a person who starts the loop sees its page only after starting a second program, and again after each restart of the computer.

## What Changes

- `npm run loop`, for a start and for `--resume`, starts the dashboard in a process of its own and prints its address. `--no-dashboard` leaves it out.
- It ends with the loop, however the loop's process ends. Its own failures never stop the loop.

This touches only the workflow's tooling. The tests start and kill real processes; a run of the loop with its page open shows it live.

## Capabilities

### New Capabilities

### Modified Capabilities

- `loop-dashboard`: the loop serves it.

## Impact

- `workflow/src/loop-driver/` (`loop-dashboard.ts`, `loop-main.ts`), `workflow/src/dashboard/` (`dashboard-main.ts`, `listen.ts`).

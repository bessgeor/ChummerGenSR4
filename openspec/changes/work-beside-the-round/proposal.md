# Work on abilities beside the loop's threads

## Why

The loop works on an ability it lacks only between two threads. On December 26 a thread waited for hours for the screen, since a person used the PC, and the revision of pull request 143 waited behind it, although planning, writing, reviewing and building it need no screen. The owner asked why the harness does not run independent work in parallel.

## What Changes

- The loop's supervisor starts the work on abilities while a thread runs, one job at a time.
- It starts none while memory is short or the week's subscription has little room.
- The model jobs of all processes of a checkout share one cap.
- A trial uses its own build of the app instead of the loop's.
- Pause, stop, the end of the loop and a killed process cover this work, too.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: abilities are built and revised beside the threads.

## Impact

- `workflow/src/loop-driver/`, `workflow/src/self/`, the model pool and the exclusive lock in `workflow/src/host/`.
- The supervisor loads it, so the loop has to be stopped and resumed once.

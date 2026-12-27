# Run the engine's checks once and keep the proof

Origin: explicit

## Why

GSD Path runs a task's check again when it takes the task in, and the checks of earlier tasks that share a file with it.
The harness has built and tested that code already, before the review. Repeating it costs minutes per task. At the same
time nothing checks what the tasks of a wave make together, once they were built side by side.

## What Changes

- When a task passed its check and its review, the harness keeps a proof for exactly that code.
- The check in a task's file no longer builds or tests. It confirms that there is a proof for the code that lies there,
  and fails otherwise.
- Once the tasks of a wave are taken in, the harness runs every check of a goal's step once on the combined result: the
  build, the goal's measure, the met goals, all tests, the saved characters and the comparison with the original. This
  leaves a proof of its own kind.

## Impact

- Area: what judges the work in the new engine. The checks themselves are those of a goal's step and don't change.
- Nothing in the loop starts the engine yet, so no goal is judged otherwise today. No prompt changes.
- Stricter than the engine alone: it never checks the combined result of tasks built side by side.
- Evidence: tests with scripted agents and builds, and tests in which the real GSD Path takes a proven task in and refuses
  one that was changed afterwards, on Linux and in CI on Windows.

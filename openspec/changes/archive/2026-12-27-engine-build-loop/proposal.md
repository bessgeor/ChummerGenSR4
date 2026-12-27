# Build an approved plan with the engine, wave after wave

Origin: explicit

## Why

The harness can build a single task of GSD Path and check a wave, but nothing drives a whole plan. GSD Path leaves that to
a chat session, which has to decide what to start next, answer waiting tasks and clean up after killed ones. A program has
to do it so that a build survives a restart and no wave starts on a result that nobody checked.

## What Changes

- The harness takes an approved plan of GSD Path from its first wave to `complete`: it has the tasks built, checks what
  they make together, hands GSD Path the verdict as the wave's review, and only then starts the next wave.
- A wave that fails is repaired by the task that GSD Path writes for it, up to the number of reviews in the plan.
- Every step is a checkpoint. After a restart the build goes on where it was; waiting tasks are answered and tasks whose
  command was killed start again with the work they had done.
- The result is one change without GSD Path's records, ready for the harness's own publishing.

## Impact

- Area: what judges the work in the new engine. GSD Path's own reviewer job is replaced by the harness's verdict: every check
  on the combined result, and the harness's reviewer where the plan asks for a review. No prompt changes.
- Nothing in the loop starts a build yet. Goals get plans of this kind with the next change, and the switch per goal comes
  with it, so the present way of taking steps stays as it is.
- Evidence: whole builds by the real GSD Path with scripted agents, builds and captures, on Linux and in CI on Windows.

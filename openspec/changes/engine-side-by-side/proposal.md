# Build tasks side by side that go on with the same earlier task

Origin: explicit

## Why

GSD Path builds tasks one after another when they change files of the same earlier task, so that the earlier task's check
runs on each result. Such groups are common when a class is taken apart, and they took about twice as long in the trial.
The harness doesn't need the rule: it runs every check on what a wave makes together before the next wave starts.

## What Changes

- The harness starts GSD Path's build driver through a small program that replaces this one rule while the driver runs. No
  file of GSD Path changes.

## Impact

- Area: when the engine's tasks are checked. Two tasks that only fail together are now refused by the wave's check, and
  repaired by the engine's repair task, instead of when the second one is taken in.
- No prompt changes, and nothing in the loop starts a build yet.

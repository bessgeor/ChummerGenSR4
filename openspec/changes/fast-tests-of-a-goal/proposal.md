# A goal leaves quick tests for what it changes

Origin: explicit

## Why

What a goal brings about can be lost again by the next change. Its measure guards only what it counts, and the comparison of screens and saved characters needs a desktop and minutes. The person's rule: a goal must build enough coverage that what matters to it is kept, preferably quick tests without a model or a window. Today such tests run 125 of the library's 1,961 methods, and a plan has to name only one to five tests.

## What Changes

- **BREAKING** for judging, stricter: a step of a goal is refused while a method that it adds, moves to another class or changes is run by no test without a window. In the goal's library every such method counts; in the app, those that have nothing to do with windows.
- The developer gets the names of these methods. Planner, developer and reviewer are told of the rule, as version `goal-v4` of the goal's prompts.

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-stage`: what a check refuses.

## Impact

- `parity/src/Parity.MethodChanges` (new), `workflow/src/goal/`. Nothing new is installed on the machine that runs the harness.

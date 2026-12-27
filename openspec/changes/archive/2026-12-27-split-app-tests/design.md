# Design

## Decisions

- **`tests/` in the root.** In `Chummer/` or `Core/` the app's projects would compile the tests in, and the loop would take them for the app's source.
- **`parity/tests/Parity.Tests` keeps its path.** The prompts of self-repair name it for tests of the tools, which stays true.
- **The goal runs all four projects.** Its list named the two mixed ones. Leaving the tools' tests out would check less than before.
- **The goal's steps reach the app's tests only.** They change the app, so they never had a reason to change the tools' tests.
- **Each side finds the repository's root itself.** The app's hosted tests took a helper of the tools' tests for it. Sharing one would tie the two again.

## What proves it

A list of all test classes, methods and data rows, made before and after the move, is the same. Both solutions build on Linux; the tests themselves need Windows and run in CI.

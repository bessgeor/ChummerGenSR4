# Verification

Checked on Linux on December 28, 2026:

- The program compiles, and `project-goals`, `goal-rules` and `guarded-goals` pass, 26 tests.
- `project-goals` of bessgeor/harness passes against this folder too, 5 tests.
- `Parity.ModelClosure`, run on a build of the current `Core/`, counts 4 uses for the root `Chummer.Improvement`, all of `System.Xml` in its `Load` and `Save`. The library targets .NET Framework 4.8.1, which starts with `.NET`.
- `npm run openspec:validate` passes.

## Unverified

- That GSD Path takes this goal to its end: that is what the goal is for.

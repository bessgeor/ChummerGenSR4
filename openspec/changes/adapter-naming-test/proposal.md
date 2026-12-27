# Keep the app's names out of the workflow's code

## Why

The adapter holds what is true only of this repository, but nothing stops a new line of code from naming the app again. Two places and six comments still do.

## What Changes

- The last two names, the class library's folder and its project file, come from the adapter. The comments that name the app's folders say what they mean instead.
- A workflow test fails when a file of `workflow/src/` names the app, a folder, form or call of it, or a term of its game. The adapter's values say most of what it looks for. The one exception is the reader of a character file's facts, which is this app's own code.
- An ability of the loop may adjust neither that test nor the adapter's.

This touches only the workflow's tooling and changes no behaviour. The developer prompt that names the project file keeps its text, letter for letter. The new test is the proof; no live run is needed.

## Capabilities

### New Capabilities

### Modified Capabilities

- `repository-adapter`: a test keeps the app's names out of the workflow's code, and the adapter holds the class library's project file.

## Impact

- `workflow/adapter.json`, `workflow/src/adapter.ts`, `workflow/src/compiled-source.ts`, `goal/goal-service.ts`, `goal/goal-prompts.ts`, `self/self-scope.ts`, comments in five files, the new `workflow/tests/app-names.test.ts` and its entries in `ci/plan.mjs`.

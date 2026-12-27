# Proposal

Origin: explicit

## Why

The harness moves to a repository of its own, and there its tests have to run without Chummer. Run without the project's files today, 12 of its 124 workflow test files fail for the lack of them, and every test needs the project's adapter. In most of these files only one or two tests read the project.

## What Changes

- `workflow/tests/sample-project/` holds what the harness's tests need of any project: an adapter and the fix schema, the same as Chummer's. CI fails when they differ.
- The tests that read Chummer's own source and characters move, with all they check, to `app-inventory.test.ts` and `project-characters.test.ts`. The files they leave run without the project.
- The other readers of the project outside the goals take its folder from `projectRoot`, so that they can run for a project in another folder.
- A test that a character file saved in UTF-16 is read now also writes one itself.

Area: tooling only (`workflow/tests`, `ci/`). No test is removed. The tests of the goals follow once their open pull requests are merged, and CI itself after that.

Evidence: the changed test files pass in this repository, and those that no longer need the project also pass in a folder that holds only the harness's side.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: the tests alone change.

## Impact

- None on the running program: `workflow/src` is untouched.

# Proposal

Origin: explicit

## Why

Five test files about the code of goals read Chummer's own goal files in a few of their tests, so all 67 of their tests run on the project's side of CI. After the move they would leave the harness's repository without tests of its goals.

## What Changes

- Goals made for the tests, `fixtureGoal` and `fixtureCoverageGoal`, replace the real files wherever a test only needs some goal.
- The four tests about what the real files say move unchanged into `workflow/tests/project-goals.test.ts`, which stays with the project.

Area: `workflow/tests` and the planner's list in `ci/plan.mjs`. No test is dropped: 71 before and 71 after. Specs do not change, because the requirement on CI's sides already says which test belongs where.

## Impact

Nothing under `workflow/src` changes, so nothing to load on the PC.

# Proposal

Origin: explicit

## Why

Five test files about the code of goals read Chummer's own goal files in a few of their tests, so all 71 of their tests run on the project's side of CI. After the move they would leave the harness's repository without tests of its goals.

## What Changes

- Goals made for the tests, `fixtureGoal` and `fixtureCoverageGoal`, replace the real files wherever a test only needs some goal.
- The four tests about what the real files say move unchanged into `workflow/tests/project-goals.test.ts`, which stays with the project.
- The test that the review rules in those files name files that exist moves there too. It looks in the project's folder and in the harness's, because the coverage goal's rule is about the harness.

Area: `workflow/tests` and the planner's list in `ci/plan.mjs`. No test is dropped: 77 before and 77 after, with those of `review-rules.test.ts`. Specs do not change, because the requirement on CI's sides already says which test belongs where.

## Impact

Nothing under `workflow/src` changes, so nothing to load on the PC.

# Verification

In two clones of this branch, each cut to its side by `ci/one-side.mjs`:

- `coverage-goal`, `declared-ways`, `goal-graph`, `goal-publication` and `goal-rules` pass in the harness's folder, for the sample project.
- `project-goals` passes for the project's folder.

After master brought `review-rules.test.ts`, it passes in the harness's folder and `project-goals` passes with both folders. The seven files hold 77 tests, as many as the six did before. `npm run ci:test` and `npm run workflow:typecheck` pass. Windows is checked by the pull request's CI.

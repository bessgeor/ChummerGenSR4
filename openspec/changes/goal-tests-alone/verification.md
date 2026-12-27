# Verification

In two clones of this branch, each cut to its side by `ci/one-side.mjs`:

- `coverage-goal`, `declared-ways`, `goal-graph`, `goal-publication` and `goal-rules` pass in the harness's folder, for the sample project.
- `project-goals` passes for the project's folder.

The six files hold 71 tests, as many as the five did before. `npm run ci:test` and `npm run workflow:typecheck` pass. Windows is checked by the pull request's CI.

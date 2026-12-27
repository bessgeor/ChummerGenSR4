# Verification

- `guarded-goals.test.ts` and `npm run ci:test` pass on Linux, with `npm run workflow:typecheck` and `npm run openspec:validate`. The whole suite runs in CI on Windows.
- The command measured a real build of the app. With an invented record for `character-model` it failed and named the framework and 840 uses, with one for a goal the build does meet it passed, and without the build it ended with status 2. It took two seconds.
- Not checked: the step in CI itself with a record, since no goal is met yet. The first pull request with a record runs it before it can be merged.

# Verification

- `npm run ci:test` (35 of 35) and `npm run openspec:validate` pass.
- `node ci/app-lines.mjs` finds no line of the app in the harness's files of this repository, in 2 seconds, with no exception.
- `app-lines.test.mjs` plants a line in a guide, a test, an excepted test and the benchmark of a made-up repository: the first two are found.
- The full test suite runs in CI on Windows, since a change of `ci/` runs everything.

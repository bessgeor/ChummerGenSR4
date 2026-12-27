# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `app-names.test.ts` (2 tests) passes: no file of `workflow/src/` but the reader of a character file's facts names the app, ten planted lines that name it are found, and three general ones are not. Its first run failed on a comment in `diagnosis/source-snapshot.ts` that named `bin/data`, which the search by hand had missed; the comment is reworded.
- `adapter.test.ts` (4 tests) and `ability-growth.test.ts` (28 tests) pass; the latter now also refuses an ability that changes the two adapter tests.
- `npm run ci:test` (22 tests) passes. Before the planner knew scans, its test that an untested file runs everything failed. The expectation for the dashboard's client now names the new test besides the one that bundles it.
- The prompt that has a step written was rendered with the same stand-in input before and after the change and compared byte for byte: the same. The seven prompts compared for `adapter-hooks` are the same too. No prompt version was changed.
- Not verified here: the workflow's other tests, which CI runs in full on Windows, since `ci/plan.mjs` changed. No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.

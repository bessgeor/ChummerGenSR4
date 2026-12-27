# Verification

- `npm run workflow:typecheck`, `npm run ci:test` (22 tests) and `npm run openspec:validate` pass.
- `adapter.test.ts` (3 tests) passes: the adapter holds the nine values, and what the program derives from them is what it was (the compiled folders and their text, the snapshot's folders, the language file, the original's folder, the local data folder, the order of the effects); an unknown value, a missing one, an empty list and a folder outside are setup errors; a repair, a proposal and an ability each find both files outside their scope.
- The workflow's tests ran on Linux: 1,135 of 1,143 pass, 2 are skipped, and 6 fail. The same 6 fail on `master` (00f2d96) there, each on a Windows path or program: one of `agents`, three of `compose-workflow`, one of `eval-certificate`, one of `git-integration`. No existing test was changed, and they still name `ChummerGenSR4.exe`, `Chummer/` and `Core/` in their own words.
- `node ci/plan.mjs --base 00f2d96` plans every job, because `ci/plan.mjs` changed.
- Not verified here: the tests on Windows, which CI runs, and the C# tests. No live run was made: nothing was captured, and `bin/ChummerGenSR4.exe` was neither started nor touched.

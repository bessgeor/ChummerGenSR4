# Verification

- `npm run ci:test` (35 of 35) and `npm run openspec:validate` pass.
- `ownership.test.mjs`: each of the repository's tracked files is on exactly one side and every entry covers some; on made-up lists a file on neither side, one on both, an idle entry and one that repeats a larger folder are named.
- A search with the functions of `ci/app-lines.mjs` over the files outside its folders found two lines of the app, both in the records of changes that moved the app's code, which are on the project's side.
- The full test suite runs in CI on Windows, since a change of `ci/` runs everything.
- Not verified live: nothing the harness runs reads the list.

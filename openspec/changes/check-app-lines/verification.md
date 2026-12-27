# Verification

- The first run found 49 lines in five files of `workflow/tests/`: `coverage-goal.test.ts` (2), `discovery-harness.ts` (13), `inventory-call-graph.test.ts` (23), `inventory-prompts.test.ts` (3) and `inventory-source.test.ts` (8). It found none in `workflow/src/`, `parity/src/`, `contracts/` or `ci/`. After the change `node ci/app-lines.mjs` finds none and takes about a second.
- `npm run ci:test` (29 tests) passes. A line planted in a made-up checkout is found and named with both its places, one in the excepted benchmark is not, and a checkout without code of the app fails.
- The 23 changed workflow test files pass on Linux (284 tests), and so does `npm run workflow:typecheck`. A first set of names changed the order of sorted lists and failed nine tests; names in the same order as before were taken instead. Three tests that read the app's own source keep the app's names, and one of them now takes the app's texts from its language file.
- The number of tests is the same: names and samples changed, no test was removed.
- `npm run openspec:validate` passes.
- Not verified here: the workflow's other tests and the new job, which the pull request's CI runs. The app was neither built nor started.

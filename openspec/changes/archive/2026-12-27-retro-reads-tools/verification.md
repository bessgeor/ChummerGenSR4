# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-job.test.ts`: a retro is given both folders, and a trial with other code only that. `due-retro`, `app-names` and `project-root` tests pass. The full suite runs in CI on Windows.
- Not verified live: whether a retro now leaves out the clock differences of the 13 repairs.

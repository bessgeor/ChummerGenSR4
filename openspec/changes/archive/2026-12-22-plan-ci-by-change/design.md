# Design

## Decisions

- **Reach by reading the sources.** From a test file the planner follows every relative path written as a string (imports, and files named for a child process). That needs no build and no list of tests to maintain.
- **Reads outside the import graph are declared, and an undeclared one is assumed to read everything.** A file that locates the checkout (`import.meta.url`, `process.cwd()`) can read any file in it. `CHECKOUT_READS` in `ci/plan.mjs` says which folders each such file reads; a file missing there makes its tests run on every change, so a forgotten file costs time. An entry that no longer lists all a file reads can hide a failure until the next full run.
- **Unknown means everything.** A changed file in no known area, or one under `workflow/` that no test reaches, runs every job or every test. The full runs twice a week catch what a wrong entry would miss.
- **A push to `master` is planned from the last commit whose run passed**, not from the push before, because a newer push cancels an older run. Everything runs when that commit is not an ancestor or a scheduled run failed since.
- **Workflow tests stay on Windows**, the only system the workflow supports. The test files are spread by their measured duration.
- **Node's own coverage** (`--experimental-test-coverage` with the lcov reporter), so no dependency is added. Coverage is reported and decides nothing.
- **GitHub's machines only.** The repository is public, and a pull request from a fork must never run code on a private machine.

## Fixture and live evidence

`ci/test/plan.test.mjs` proves the planner's rules on this checkout. Only runs on GitHub prove the workflow file, so the pull request's runs are the live evidence. `bin/ChummerGenSR4.exe` is never started; the build of the app checks its hash before and after.

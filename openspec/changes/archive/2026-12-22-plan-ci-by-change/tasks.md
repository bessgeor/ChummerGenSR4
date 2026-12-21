# Tasks

## 1. Planned CI

- [x] 1.1 Add the planner with its tests. Evidence: `npm run ci:test` passes.
- [x] 1.2 Add the test runner and the coverage report. Evidence: the whole workflow suite passes through the runner and the report counts every test file.
- [x] 1.3 Replace the workflow file with planned jobs and the gate, and describe it in `AGENTS.md`. Evidence: a run of the pull request in which every job ran and `gate` passed.

## 2. Verification and archive

- [x] 2.1 Record the runs in `verification.md`. Evidence: the file.
- [x] 2.2 Archive the change with `openspec archive plan-ci-by-change`. Evidence: `npm run openspec:validate` passes after the archive.

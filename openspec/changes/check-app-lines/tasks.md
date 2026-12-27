# Tasks

- [ ] 1.1 Add the check with its exceptions and tests. Evidence: `npm run ci:test` passes, with a planted line that is found.
- [ ] 1.2 Replace the lines it finds with made-up ones. Evidence: `node ci/app-lines.mjs` finds none, and the changed workflow tests pass.
- [ ] 1.3 Run it in CI as a planned job. Evidence: the planner's tests, and the job in the pull request's run.
- [ ] 1.4 Update `AGENTS.md` and write `verification.md`. Evidence: `npm run openspec:validate` passes.
- [ ] 1.5 Archive the change. Evidence: `npm run openspec:validate` passes after it.

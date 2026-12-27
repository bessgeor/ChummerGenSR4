# Tasks

- [ ] 1.1 Move the tests of the app's code with their fakes to new projects in `tests/`. Evidence: both solutions build, and the lists of tests before and after are the same.
- [ ] 1.2 Let the check find links to the app and drop its exceptions for the mixed projects. Evidence: `npm run ci:test` passes, and the check finds the seven links of the old `Parity.Tests`.
- [ ] 1.3 Run the new projects in CI and for the goal. Evidence: the planner's and the goal's tests, and the number of tests in CI before and after.
- [ ] 1.4 Update `AGENTS.md` and write `verification.md`. Evidence: `npm run openspec:validate` passes.
- [ ] 1.5 Archive the change. Evidence: `npm run openspec:validate` passes after it.

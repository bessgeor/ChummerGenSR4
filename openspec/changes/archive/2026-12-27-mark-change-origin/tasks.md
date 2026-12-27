# Tasks

- [x] 1.1 Write `ci/change-origin.mjs` with tests. Evidence: `npm run ci:test` passes.
- [x] 1.2 Run it as the job `origin` and have `gate` need it. Evidence: `gate.test.mjs` passes, and the job passes on this pull request.
- [x] 1.3 Have the harness write the trailer in its commits. Evidence: the tests of publication, self-repair, abilities, promotion and tuning pass.
- [x] 1.4 Write the line in fix changes. Evidence: `fix-changes.test.ts` passes.
- [x] 1.5 Ask for both in `AGENTS.md` and `openspec/config.yaml`. Evidence: `openspec instructions proposal` shows the rule.
- [x] 1.6 Write `verification.md`. Evidence: `npm run openspec:validate` passes.
- [x] 1.7 Archive the change. Evidence: `npm run openspec:validate` passes after it.

# Tasks

- [ ] 1.1 Add `workflow/adapter.json` and its reader. Evidence: `adapter.test.ts` passes.
- [ ] 1.2 Take the values from it in the fourteen files that held them. Evidence: typecheck passes, and the workflow's tests pass unchanged.
- [ ] 1.3 Keep it out of the loop's reach and tell CI what the reader reads. Evidence: `adapter.test.ts` and `npm run ci:test` pass.
- [ ] 1.4 Update `AGENTS.md` and write `verification.md`. Evidence: `npm run openspec:validate` passes.
- [ ] 1.5 Archive the change. Evidence: `npm run openspec:validate` passes after it.

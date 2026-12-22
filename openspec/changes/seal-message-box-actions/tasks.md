# Tasks

- [ ] 1.1 Take the sealed action's fields from the case file's contract. Evidence: tests that seal an `answerMessageBox` action and compare the fields with the contract's pass; the first fails without the change; `npm run workflow:typecheck` passes.
- [ ] 1.2 Seal the contexts of the recorded run that failed, and write `verification.md`. Evidence: every cluster of its triage gets a context.
- [ ] 1.3 Archive the change with `openspec archive seal-message-box-actions --skip-specs`. Evidence: `npm run openspec:validate` passes after the archive.

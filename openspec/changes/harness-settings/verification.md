# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` (22 of 22) pass.
- `harness-settings.test.ts`: the committed file gives scenario jobs their own step and every other kind the default; an unknown key, an unknown job kind, numbers that don't rise and a missing file are refused; the loop can change neither the file, nor its reader, nor its test.
- `adapter`, `app-names`, `self-repair` and `ability-growth` tests pass with the changed scope.
- The full test suite runs in CI on Windows.
- Not verified live: nothing uses the numbers yet.

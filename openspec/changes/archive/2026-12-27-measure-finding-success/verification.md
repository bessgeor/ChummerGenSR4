# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-success.test.ts`: shares and means, also over lists; a mean leaves out rows without the number; every reason for which a measure is refused; waiting, reached and not reached over the newest rows; retros of versions 1 and 2 are still read.
- `retro-job.test.ts`, with made-up records and a scripted agent: a finding waits, is not reached and then is reached as later reviews come in, and the next retro reads that; the command's lines.
- `retro-tasks`, `retro-costs`, `retro-counts`, `due-retro`, `dashboard`, `harness-settings`, `app-names` and `project-root` tests pass. The full suite runs in CI on Windows.
- Not verified live: no real model has chosen a measure yet, so how good its choices are is open until the first retros. The dashboard's new line was not looked at in a browser; its data is tested.

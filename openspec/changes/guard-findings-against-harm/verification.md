# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-success.test.ts`: every reason for which a guard is refused; a target reached with harm is not reached and says what the guard is at; a guard whose number is gone is broken; retros of versions 1 and 3 are read without a guard.
- `retro-job`, `retro-goal` and `retro-tasks` tests, with made-up records and a scripted agent: the guard is asked for, stored with today's value and listed by the command.
- `build-tool.test.ts`: the work on a missing tool reads the guard. `dashboard.test.ts`: a finding without a guard is shown as before.
- `due-retro`, `retro-counts`, `retro-costs` and `app-names` tests pass. The full suite runs in CI on Windows.
- Not verified live: no real model has chosen a guard yet, so how good its choices are is open until the next retros.

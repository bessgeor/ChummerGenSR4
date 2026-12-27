# Verification

- `npm run workflow:typecheck`, `npm run ci:test` (35 of 35) and `npm run openspec:validate` pass.
- `project-root.test.ts` starts real commands: for a scratch project without an adapter, with a relative path, with an adapter and no records, and with `--self-repair`; each exits with 3 and names what is wrong or where it looked.
- `harness-root`, `adapter`, `app-names`, `loop-dashboard`, `dashboard`, `supervise-loop`, `inventory-command` and `self-repair` tests pass on Linux.
- The full test suite runs in CI on Windows.
- Not verified: a whole round on a project in another folder, which needs a desktop.

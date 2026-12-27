# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `dashboard.test.ts`: the server gives the costs of all time and of the last days, the counts and the retros with the records behind their findings, refuses a wrong number of days, and keeps no agent's answer in memory. The client bundles.
- `retro-counts.test.ts`, `retro-costs.test.ts` and `retro-job.test.ts` pass: the commands say what they said.
- Looked at in Chromium with made-up records, 1280 and 420 pixels wide: the tab, its tables, a trial's finding, and a period without jobs.
- The full test suite runs in CI on Windows.
- Not verified live: the tab over the records on the owner's machine, and how long adding them up takes there.

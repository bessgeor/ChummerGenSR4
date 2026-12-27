# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-tasks.test.ts`, with made-up records and a scripted agent: which jobs are one task, with scenarios written ahead; when a task counts; that a new prompt does not start the count again; the row of a task; what the job's folder holds, without hidden jobs; what the next retro covers; the limits of the table and the copies; no exit to tuning; a stored retro of the first version; the numbers in the settings; the loop's choice; the command.
- `retro-job`, `retro-counts`, `retro-costs`, `due-retro`, `harness-settings`, `dashboard`, `app-names` and `project-root` tests pass. The full suite runs in CI on Windows.
- Not verified live: no retro of tasks ran on real records yet, and the dashboard's table was not looked at in a browser after its new rows; its data is tested.

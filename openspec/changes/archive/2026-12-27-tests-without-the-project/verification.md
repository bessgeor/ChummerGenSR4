# Verification

On Linux, on top of master `67c810e`.

- `npm run workflow:typecheck`, `npm run ci:test` (51 tests), `npm run openspec:validate` and `node ci/app-lines.mjs` pass.
- In this repository the 15 test files that changed or lead to a changed one pass, among them `app-inventory`, `project-characters`, `committed-cases` and `committed-tuning`.
- **Without the project.** In a folder that holds only the files of the harness's side in `ci/ownership.json`, with `HARNESS_PROJECT` naming the sample project, `adapter`, `app-options`, `project-root`, `discovery-aim`, the four `inventory-*` files that lost their last test, `fix-changes`, `fix-promotion`, `app-names`, `diagnosis-graph` and `guarded-goals` pass.
- All 124 files ran there once before the change, with only the adapter added: the ones that failed for a missing project file are those changed here, the two that stay on the project's side (`committed-cases`, `inventory-command`) and three of the goals (`coverage-goal`, `goal-graph`, `goal-rules`).
- No test is lost: the four `inventory-*` files have one test less each and `app-inventory` has the four; `discovery-aim` keeps its eight, and what two of them checked on Chummer's characters is in `project-characters`.

Not verified: the tests of the goals without the project (`goal-publication` needs it since today, too), and the same run on Windows. Both come with the change that gives CI its two sides.

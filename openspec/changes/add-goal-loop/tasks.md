# Tasks

Each task names the tasks it builds on as `(after: …)`, by number in this list or as `<change>#<number>` for a task of another change; `[desktop]` marks a task that needs a live run on the desktop.

## 1. Goal files and the command

- [ ] 1.1 Add `goals/` with the goal file schema (`workflow/src/goal/goal-file.ts`), an example goal for the tests, and `npm run goal` with `--goal`, `--resume`, `--stop`, `--status`, `--approve` and `--unattended`. Evidence: workflow tests for a valid goal, each invalid field, and each argument error.

## 2. Assess and judge

- [ ] 2.1 (after: 1.1) Add the goal graph's `assess` and `judge` nodes: gates and metrics run in the goal worktree, `assessment-<n>.json`, the metric regression rule, and the judge job whose verdict is recorded beside the gates' result. Evidence: workflow tests for a passing and a failing gate, a timeout, a metric that prints no number, a regressing metric, and a judge that disagrees in each direction.

## 3. Plan and validate

- [ ] 3.1 (after: 2.1) Add the `plan` and `validate` nodes: the planner job and its prompt, the OpenSpec change it writes, the deterministic validator, and bounded retries with the rejection reasons. Evidence: workflow tests for an accepted plan, and for plans rejected for strict validation, task count, a missing or cyclic dependency and a file outside the areas.

## 4. Approve and execute

- [ ] 4.1 (after: 3.1) Add `approve` (interrupt and `--approve`, `--unattended` with a planner certificate) and `execute`: a worktree per task, the implementer, the checks, the reviewer, fix rounds, merge commits on the goal branch, `[desktop]` tasks through a workflow thread, and the archive of the change. Evidence: workflow tests with fake agents for a task that passes, one that fails its checks after the last fix round, a blocking finding fixed, a desktop task, a merge conflict, and a resume after each node.
- [ ] 4.2 (after: 4.1) End the run `achieved`, `budget_exhausted`, `stopped` or `failed` with its exit status, merge the goal branch into the starting branch when achieved, and write `out/goal/<run>/run.json` with every step. Evidence: workflow tests for each ending and for `--status`.

## 5. Evaluation

- [ ] 5.1 (after: 4.1, 2.1) Write eval records for the `plan`, `implement`, `review` and `judge` jobs with the labels of the design, make `plan` and `judge` evaluated job kinds with prompt versions, datasets, comparisons and certificates, and tuning targets. Evidence: workflow tests for each label, a frozen dataset of plan records, and a certificate check for `--unattended`.

## 6. Docs, verification and archive

- [ ] 6.1 (after: 4.2, 5.1) Document `npm run goal` and goal files in `AGENTS.md` and `README.md`. Evidence: `npm run workflow:typecheck`, `npm run workflow:test` and `npm run openspec:validate` pass (recorded in `verification.md`).
- [ ] 6.2 (after: 6.1) [desktop] Run `npm run goal` live on a small fixture goal through one planned change with one desktop task; record in `verification.md` the canonical hash before and after, each step's outcome, the judge's verdicts against the gates, the eval records written, fixture-tested scope apart from live evidence, and what remains unverified.
- [ ] 6.3 (after: 6.2) Archive the change with `openspec archive add-goal-loop`. Evidence: `npm run openspec:validate` passes after the archive.

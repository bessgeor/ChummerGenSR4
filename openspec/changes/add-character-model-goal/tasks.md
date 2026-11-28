# Tasks

Each task names the tasks it builds on as `(after: …)`, by number in this list or as `<change>#<number>` for a task of another change; `[desktop]` marks a task that needs a live run on the desktop.

## 1. Checks

- [ ] 1.1 Add `goals/checks/ModelClosure` (.NET 10, `System.Reflection.Metadata`, no new package) with `--root`, `--forbid`, `--count` and its exit statuses, and add its tests and build to the CI job. Evidence: tests on fixture assemblies where a forbidden type is reached through a field, a base type, a generic argument, a method signature and only a method body, one where it is reached only from a type outside the closure, and an unreadable assembly and missing root type.
- [ ] 1.2 Add `goals/checks/parity-verified.mjs`. Evidence: a workflow test with stored outcomes for `verified_for_scope`, differences remaining, a budget exhausted and a workflow exit of 2.

## 2. The goal

- [ ] 2.1 (after: 1.1, 1.2, add-goal-loop#1.1) Add `goals/character-model.json` with the objective, gates, metric, areas and a budget, valid against the goal file schema. Evidence: the schema test accepts it; each gate and the metric run on the current source with their results recorded in `verification.md` (the netstandard and closure gates fail, the metric is the baseline count).

## 3. Docs, verification and archive

- [ ] 3.1 (after: 2.1) Document the goal and its checks in `AGENTS.md` and `README.md`. Evidence: `npm run workflow:typecheck`, `npm run workflow:test`, the checker's tests and `npm run openspec:validate` pass (recorded in `verification.md`).
- [ ] 3.2 (after: 3.1) [desktop] Run the parity gate live on the current source; record in `verification.md` the canonical hash before and after, the thread's execution outcomes apart from its visual results, its outcome, fixture-tested scope apart from live evidence, and what remains unverified.
- [ ] 3.3 (after: 3.2) Archive the change with `openspec archive add-character-model-goal`. Evidence: `npm run openspec:validate` passes after the archive.

# Tasks

- [x] 1.1 Ask the planner for the new fields and refuse a plan without them. Evidence: `goal-rules.test.ts`.
- [x] 1.2 Write the task file, and have GSD Path's checker read it in CI. Evidence: `node --import tsx ci/task-format.mjs`.
- [x] 1.3 Refuse a step without its planned tests or those of accepted steps, and show the reviewer altered ones. Evidence: `goal-graph.test.ts`, `goal-rules.test.ts`.
- [x] 1.4 Describe it in `AGENTS.md`.
- [x] 1.5 Write `verification.md`. Evidence: `npm run openspec:validate` passes.

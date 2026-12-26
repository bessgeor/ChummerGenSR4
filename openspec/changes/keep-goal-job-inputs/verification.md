# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `goal-*.test.ts`, `self-repair.test.ts`, `eval-labels.test.ts` and `dashboard.test.ts` pass on Linux (96 tests). `goal-graph.test.ts` makes the prompt of all seven jobs of a step with two rounds again from their kept inputs, and finds the commit of each still there; a step the desktop ended is labelled so and leaves the next task's size as it was.
- Not verified live: a goal job on the desktop. The goal waits for its coverage.

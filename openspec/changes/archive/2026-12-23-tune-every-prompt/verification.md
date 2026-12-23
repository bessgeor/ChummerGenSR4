# Verification

- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.
- `tuning-auto-kinds.test.ts` runs the scenario prompt's tuning over a real discovery thread's records with stand-in agents: a better candidate is activated, one that gives up is not taken, a dataset without a partition ends the tuning, records whose folder is gone make nothing due, a challenge whose hypothesis is unknown is left out, and a candidate that reaches less on the test items, or is compared on fewer of them than needed, is not taken.
- `tuning-auto.test.ts`, `tuning-graph.test.ts` and `tuning-worktree.test.ts` pass, so the hypothesis prompt is tuned as before.
- Not verified live: a tuning of a discovery prompt by real models.

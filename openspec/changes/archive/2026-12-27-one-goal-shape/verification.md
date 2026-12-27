# Verification

- The five prompts of a goal's jobs, built from `character-model` before and after the change, are the same byte for byte (SHA-256 of all together `5be6b41f…`).
- While the coverage file was moved, a script compared its library, counts, percentages, targets, exceptions and blind spots with the old file: all equal.
- `goal*.test.ts` and `coverage-goal.test.ts` pass, also for a thread that kept a goal of the old shape. `npm run workflow:typecheck` and `npm run openspec:validate` pass. The rest runs in CI.
- Not checked here: the first live round, which measures the coverage goal once more.

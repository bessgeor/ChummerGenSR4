# Verification

- The tests of goals, coverage, publication, the loop, discovery and self-repair pass on Linux, with `npm run workflow:typecheck` and `npm run openspec:validate`. The whole suite runs in CI on Windows.
- `goal-publication.test.ts` publishes a record in a real git repository, with a GitHub that answers from memory: merged once, held for a missing fix or case and for a changed goal, taken up again after a failed `gate`, and not opened again after it was closed.
- `goal-graph.test.ts` records a goal that a thread met, and none when its step could not be merged.
- Not checked: a real met goal. No goal of this repository is met yet.

# Verification

- The tests of goals, the loop, publication and self-repair pass on Linux, with `npm run workflow:typecheck` and `npm run openspec:validate`. The whole suite runs in CI on Windows.
- `goal-graph.test.ts` runs a step in a real git repository with scripted agents: it breaks a met goal, goes back once and is accepted, and one that breaks it in every round ends with that goal's name.
- `goal-loop.test.ts` and `loop-driver.test.ts` cover when a goal is blocked, and that the loop goes on with the next. `goal-publication.test.ts` covers each way to lift the block but the deleted file.
- Not checked: a real conflict. No goal is met yet.

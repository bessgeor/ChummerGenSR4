# Verification

- 413 tests of goals, coverage, the loop, publication and the options pass on Linux, with `npm run workflow:typecheck` and `npm run openspec:validate`. Four fail there as on `master`: they need Windows paths or `LOCALAPPDATA`. The whole suite runs in CI on Windows.
- `loop-driver.test.ts` runs a loop with `--goals` over scripted threads: the first meets its goal, the next goal becomes ready and gets the patience of three threads, and the loop leaves it and ends.
- `goal-loop.test.ts` covers leaving a goal for another, not taking it again, `--max-runs`, and that a loop with `--goal` decides as before.
- `coverage-goal.test.ts` covers the order, waiting for a goal that changes the source, and `--goal coverage`.
- Not checked: a real loop with `--goals`. The live loop still runs with `--goal character-model`.

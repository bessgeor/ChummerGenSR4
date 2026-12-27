# Verification

- The tests of goals pass on Linux, with `npm run workflow:typecheck` and `npm run openspec:validate`. The whole suite runs in CI on Windows.
- GSD Path 1.7.1's own checker accepted a task the harness wrote, with quotes, a heading and `#` in its texts, and refused the same task without tests.
- `goal-graph.test.ts` runs two steps in a real git repository with scripted agents and test results: the first goes back once for a missing planned test, the second is refused for losing it.
- The results file of xUnit was read from a real run of a small project (xunit.v3 3.2.2, the app's version): facts, theories, display names, nested and inherited classes, and a skipped test.
- Not checked: how real models fill the new fields. No step ran with these prompts yet.

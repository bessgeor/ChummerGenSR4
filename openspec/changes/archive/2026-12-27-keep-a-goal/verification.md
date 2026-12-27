# Verification

- The affected tests of the workflow and of CI's scripts, the type check and `npm run openspec:validate` pass on Linux, and so do the 11 tests of `Parity.MethodList`.
- `goal-graph.test.ts` plays a goal whose measure is met while a method has no quick test: the goal isn't met, a step without a new test goes back to its developer, and the goal is met once the tests are enough.
- A trial on CI's Windows machine held a made-up met goal to the app's own quick tests. They run 53 of 719 counted methods, 7.3 %. With 5 % asked for the check passed in 39 seconds. With 100 % it failed in 29 seconds and named the methods.
- `bin/ChummerGenSR4.exe` is unchanged.
- Not tried: a real model planning and writing these tests.

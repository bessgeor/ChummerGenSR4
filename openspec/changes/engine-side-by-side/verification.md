# Verification

Tested on Linux, Node 22, git 2.43 and Python 3. The same tests run in CI on Windows. The real GSD Path 1.7.1 starts and
lands the tasks in a scratch repository; all agents, builds and captures are scripted. No model and no app ran.

- **Side by side** (`gsd-path-side-by-side.test.ts`): two tasks of the second wave change two files of the first wave's
  task. GSD Path gives both a folder of their own, and the checked result holds both changes. With the replaced rule taken
  out the test fails: one of the two then has a round for itself.
- **A result that only fails together** is refused by the wave's check and repaired (`gsd-path-build-repair.test.ts`,
  3 pass).
- The engine's other tests that were run again pass: package 8, wave check 5, build loop 3. `npm run ci:test` (55 pass),
  `npm run workflow:typecheck` and `node ci/app-lines.mjs` pass.

## Not verified

- A project that brings its own copy of GSD Path's scripts. The closed prototype, pull request 270, ran that case with the
  same way of replacing the rule; this program's comparison with the published file was only read.
- The time saved with real models. In the prototype, with stand-ins that work 10 seconds, four such tasks took 58 instead
  of 92 seconds on Windows.

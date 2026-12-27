# Verification

Tested on Linux, Node 22, git 2.43 and Python 3. The same tests run in CI on Windows. All agents, builds and captures are
scripted; no model and no app ran.

- **Proofs** (`gsd-path-proofs.test.ts`, 3 pass): the tree changes with an added file, a removed one and one line end, and
  not with the engine's records, ignored files or what is staged. A task's check, started in the shell as the engine does,
  passes only with a proof of its kind for the present code, also from a folder with spaces in its name. It fails without
  the harness's variable.
- **The engine** (`gsd-path-desk.test.ts`, 5 pass): the real GSD Path 1.7.1 takes two proven tasks in, and the task's log
  names the proof. It takes nothing in when the task's file was changed after the proof. The project's check fails on both
  tasks together until there is a proof of all checks for them.
- **Tasks** (`gsd-path-rounds.test.ts`, 6 pass): the proof is there once the review approved, and none for a task that was
  given up.
- **A wave** (`gsd-path-wave-check.test.ts`, 4 pass): two tasks built side by side are checked together once: the build,
  the measure, both kinds of tests, the saved characters and the comparison, without a model job. A second call builds
  nothing. A test or a screen that fails only on the combined result leaves no proof and is told. A lost capture run is
  told apart and runs again. Repaired code is checked anew.
- `npm run ci:test` (55 pass), `npm run workflow:typecheck`, `node ci/app-lines.mjs` and `ci/task-format.mjs` pass.
- Finding the tree of this repository (2,700 files) takes 0.6 s.

## Not verified

- The checks of a wave with real builds and captures. That needs the build loop, a later change, on the user's PC.

# Verification

- A list of every test class, method and data row (825 lines), made from the sources before and after the move, is the same.
- The number of tests on CI's Windows machine is the same, and all pass: 359 in `Parity.Tests` before (run of pull request 211), 305 there and 54 in `Chummer.Tests` after; 83 in `Parity.Hosted.Tests` before, 70 there and 13 in `Chummer.Hosted.Tests` after.
- `dotnet build` of `parity/Parity.slnx` and `tests/AppTests.slnx` succeeds on Linux without warnings.
- No project file under `parity/` names `Chummer/`, `Core/` or `tests/`. `node ci/app-lines.mjs` finds nothing with its two exceptions for the mixed projects gone, and finds the seven links in the old project file of `Parity.Tests`.
- `npm run ci:test` (30 tests) passes, and so do the workflow tests of the goals, the adapter and self-repair (79 tests).
- `git diff` shows no change in `parity/src/` or `workflow/src/`.
- `npm run openspec:validate` passes.
- Not verified: a step toward the goal `character-model` with the four test projects. That goal waits until the coverage goal is met. No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.

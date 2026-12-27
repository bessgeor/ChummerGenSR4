# Verification

- Before the change, the test ran 42 times on Linux, 14 at a time on 4 cores: it failed in about half of the runs, with the same error as on CI (one repair job of the first cluster instead of two). In the failed runs the first cluster ended as `fixed`.
- After it, the same test with the same assertions ran 28 times, 14 at a time: 28 passed.
- The 10 test files that use the fake host pass on Linux: 144 tests.
- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- Only files in `workflow/tests/` change. No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.
- Not verified here: the failure itself on CI's Windows machine, which happened once and was not repeated there.

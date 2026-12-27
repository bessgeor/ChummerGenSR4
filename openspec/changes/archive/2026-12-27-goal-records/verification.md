# Verification

- 426 tests of goals, retros, discovery, diagnosis, repair, the loop, the dashboard and labels pass on Linux, with `npm run workflow:typecheck` and `npm run openspec:validate`. The whole suite runs in CI on Windows.
- The five prompts of a goal's jobs are the same as before this change.
- Not checked here: the store on the PC. Its records are read by the same translation that the test shows.

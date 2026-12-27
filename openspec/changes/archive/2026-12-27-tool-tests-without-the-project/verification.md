# Verification

- On Windows, in the pull request's CI on commit `a7c817d`: 353 tests of `Parity.Tests` pass, among them `ProjectTests` on Chummer's own files, and the other test projects as before.
- On Linux the solution builds without warnings, and `node ci/app-lines.mjs` and `npm run openspec:validate` pass.
- The 87 test cases of `StagingTests`, `CaseFileLoaderTests` and `CaptureRunTests` are 91 now. Each one that left them is in `ProjectTests` or `PinnedHashTests`.

Not verified: the unmarked tests in a checkout without the project's files. The change that gives CI its two sides runs them so.

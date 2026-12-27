# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `harness-root.test.ts`: with a project and a harness in two folders the capture and compare tools and the build script come from the harness's, the script gets the project's folder, and the script itself looks for the app in the folder it is given. `goal-rules.test.ts`: the goal's tools come from the harness's folder.
- Of the tests that reach the changed files, run on Linux: `steps`, `context`, `lanes`, `check`, `fix-changes`, `fix-promotion`, `retro-job`, `eval-grader`, `app-names`, `adapter`, `self-repair`, `ability-growth` and `tuning-auto-kinds` pass. One test of `eval-certificate` fails, as it does on Linux on master.
- A test that staged the tools in a scratch folder wrote into the checkout's own tool folder once the tools came from the harness's root. `steps.test.ts` now gives its scratch folder as both roots, and `workflowPaths` says so.
- The full test suite and the build of the app by the changed script run in CI on Windows.
- Not verified live: a build and a capture by the loop. The next round after loading shows them.

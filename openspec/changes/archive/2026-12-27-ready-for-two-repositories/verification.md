# Verification

## Rehearsed on Linux with two repositories

A script made the harness's repository from this branch (only its files and their 1,157 commits) and a second one without the harness's files, whose `workflow/harness-version.json` names the first's newest commit.

- **The harness alone**, for its sample project: 1,312 of 1,316 workflow tests passed. One of the other four expected the project in its own source tree; it is adapted here and passes. The other three (`agents`, `eval-certificate`, `git-integration`) fail on Linux on master too. This full run was made before master with pull request 272 was merged in. After it the type check, `ci:test` and the tests of this change and of the engine passed again.
- **The project with the harness beside it**: its 20 workflow tests pass.
- `npm run ci:test` passes for one repository (57), two (57) and the harness alone (56, and the comparison of the sample project is skipped).
- The planner plans no job of the other side, `check-proposal.ts` judges a commit of the harness alone, and the check of the change origins reads the project's repository.
- The capture and compare tools built from both folders are the same byte for byte, so the recorded captures stay valid.

In this repository the type check, `npm run ci:test`, `npm run openspec:validate` and the tests of publishing pass. The pull request's CI runs everything on Windows.

## Not verified

- The C# tests and the build of the app in two repositories: only CI on Windows can show that. CI has run them from two folders of one repository before.
- A pull request of the harness's version on GitHub: the test uses two local repositories and a stand-in for GitHub.
- No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.

# Verification

## Tests

- `workflow/tests/self-program-repository.test.ts`, with two scratch repositories that have an `origin` and a GitHub stand-in each: a discovered case, published by the loop's own steps, is one merged pull request of the project; a repair is one merged pull request of the harness. Neither repository gets the other's branch, the harness's checkout holds the repair and the project's stays at its commit. A proposal stays open in the harness's repository.
- The same file: the app of a trial comes from the project's commit and not from an unfinished edit, its worktree is removed also after a failure, and a change's tests run without `HARNESS_PROJECT`.
- The existing tests of self-repair, abilities, the supervisor and the loop pass unchanged. In `project-root.test.ts` the check that self-repair is refused became a check that it looks for the loop in the project's folder.
- On Linux, the 20 workflow test files that touch the changed code: 223 tests passed. `npm run workflow:typecheck`, `npm run ci:test`, `node ci/app-lines.mjs` and `npm run openspec:validate` pass.

## Rehearsal of the real command

`loop-main.ts --self-repair --pull-requests` ran on Linux from one scratch folder (the harness) with `HARNESS_PROJECT` naming another, with local bare remotes and a script in the place of `gh`. An approved repair waited in the project's `out/self/`.

- The thread stopped with status 3, since the scratch project holds no app.
- The supervisor opened the repair's pull request in the harness's repository, merged it, took it into the harness's checkout and resumed the loop on it.
- Every call of `gh` started in the harness's folder and named its repository. The project's repository kept its one branch and got no pull request.
- The next failure started a new repair, which ended at once because no model was available.

## Unverified

- The project's half through the real command: a thread that ends needs the Windows apps. The test runs the same publishing steps.
- A trial of an ability for a project in another folder on a desktop.
- No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.

# Design

## Decisions

- `programRepository(folder)` makes everything a change of the program needs of its repository at once: git, worktrees, GitHub and the update of the checkout. The loop passes the harness's root, so no part can be taken from the project by mistake.
- The records of this work stay under the project's `out/self/`. They are output of its runs, and the retros and the dashboard read them there. The harness's checkout gets no `out/`.
- The app for a trial comes from a worktree of the project's commit, not from its working tree, in which a thread may be working. No ability changes the app.
- The publishing of the project's changes is not touched: it already works in the project's root.

## Known limits

- A pull request of the harness tells what failed or which items of the project's goal are out of reach. For a private project with a public harness that would show names of the project. This has to be settled before the harness works on such a project; today both are one public repository.
- The harness's tests need an adapter of their own once its repository has no project in it. That belongs to the move.

## Fixture and live evidence

Tests with two scratch repositories, and one run of the real loop command on two scratch folders with a stand-in for the GitHub CLI. No live run on Windows is needed, since nothing changes while both are one folder.

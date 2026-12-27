# Design

## Decisions

- **The levels judge the result.** The old rule kept out a source nobody had checked. But every level runs on the merged source, over the whole case file, so what two patches do together is compared with the released app before anything is promoted.
- **`git merge-tree`, not `cherry-pick`.** It merges commits without a worktree, tells conflicts by its exit status and names the files. Git crashes when it merges a file's content in a worktree with the empty attributes our commands use. The merged tree then goes into the worktree byte for byte.
- **A conflict stays final.** A next attempt starts from the thread's source again and would meet the same lines.
- **A patch that is already in is refused before the build.** It used to be refused as a changed file; now it would run all four levels to find that nothing is left to commit.
- **An undone fix is told by its change, not by its files.** Two fixes of a thread can now share a file, so a person who undoes one leaves the file different from before it. Publication now also asks whether taking the change back would change anything.

## Risks

- Two changes can merge cleanly and still not work together. The build and the levels find that as far as the cases reach, the same limit every fix has.

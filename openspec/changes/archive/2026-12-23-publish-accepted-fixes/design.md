# Design

## Decisions

- **Git is the list of what to publish.** Every fix the loop merged carries a `Merged-Fix` trailer. Those on the branch the default branch lacks are pending, so an interrupted or failed publication needs no state of its own.
- **One fix at a time, oldest first.** A later fix was verified on top of the earlier ones. It is published when they are merged, so every pull request is based on the default branch and holds one fix.
- **The commit is made without a checkout.** `git merge-tree` replays the fix's merge onto the default branch, and the commit takes the fix commit's author and dates, so a repeated step makes the same commit. The checkout the loop runs in is not touched.
- **A marker in the first line names the fix.** Only pull requests from the repository's own branches are read: anybody can open one from a fork with the same text.
- **Merge only what was verified.** Before the merge the loop checks that the head commit is its own fix on a commit of the default branch, that it changes nothing outside `Chummer/`, `Core/` and `fixes/`, and that the newest `gate` run of that commit by GitHub Actions succeeded. The merge names the commit, so a push in between makes it fail. GitHub's own auto-merge would merge at once where no check is required.
- **Model text goes into code blocks** without absolute paths, so it can mention nobody, close no issue and name no folder of the machine.

## Risks

- CI runs on the fix merged with the default branch, but the screenshots were compared on the loop's branch. When the default branch moved on in the app itself, the combination was not captured; the next thread captures the loop's branch only.
- Waiting for CI holds the loop for some minutes per fix, at most an hour.

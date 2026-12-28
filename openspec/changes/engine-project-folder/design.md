# Design

- **A worktree of the goal's repository, not another clone.** A goal beside the loop already has a clone of its own
  (`goal-folders.ts`), and the jobs need the project's commits in the repository that their own worktrees come from.
- **GSD Path starts its records itself** (`detect_project.py initialize`, `pipeline_git.py bind-initial`, then the state's
  transition). It insists on the exact published commit, so the harness fetches first.
- **Always from `inspect`.** GSD Path would skip that phase in an empty repository; the harness's phases start with it.
- **The branch's number is the first free one**, here and at origin, since a repository can serve several goals.
- **What counts as started** is the branch in `STATE.md`, which the last of the three steps writes.

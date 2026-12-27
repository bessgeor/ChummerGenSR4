# Let one process at a time work on the worktrees

## Why

CI on pull request 180 failed: one process listed the repository's worktrees while another removed one, and git stopped with `failed to read …/worktrees/thread-4/commondir`. Git does not guard these registrations between processes. Since work runs beside the loop's threads, this could end a side job or the loop.

## What Changes

- Of all processes, one runs `git worktree` at a time.
- A fetch or checkout that meets a registration that vanishes runs again.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: work beside a thread and the thread may use worktrees at the same moment.

## Impact

- `workflow/src/git/branch-git.ts`. The loop and its supervisor both load it.

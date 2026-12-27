# Design

- **A lock instead of only repeating.** A stress run of two processes on git 2.43 showed more than the failed listing: adding fails while another removes the last worktree, since git deletes the empty folder. An addition that failed halfway is not safely repeated, so these commands do not meet at all.
- **In the one place all commands go through**, so nobody can forget it. The lock is one of the operating system in the git folder, as `run.lock` is, and ends with its process.
- **Fetch and checkout read the registrations, too**, but a fetch may take minutes, so they do not take the lock. They run again when git names another worktree's registration as the cause, at most 20 times. Both may be repeated safely.

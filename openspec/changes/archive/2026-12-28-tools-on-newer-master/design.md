# Design

- Why the rule exists for abilities: an ability starts from what the running program's coverage lacks, and its trial needs
  the running capture tool and the unchanged one to be the same. A merged newer program may have the ability already. So for
  abilities it stays. Repairs keep it too: a newer program may have solved the failure.
- A tool has neither. Its plan reads the newest source, where it may find the finding solved. Its jobs, compiling and tests
  run in worktrees of that commit.
- The running, older program applies its own rules to the change. CI's job `proposal` applies those of the default branch
  before anyone merges it, so an older rule lets nothing through.
- The checkout is compared with the merge base of its branch and the default branch, the last commit it took in. A newer
  default branch is then no difference, and an edit still is.
- Kinds that wait for the program are remembered in the supervisor until the last ended thread is another one, which is when
  a newer program was taken in or could not be.

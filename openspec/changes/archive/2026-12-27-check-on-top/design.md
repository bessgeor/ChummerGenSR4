# Design

- **CI checks again, not the PC.** The job builds the app, holds it to the goals that were met and runs its tests. The screens are compared in the next thread of either goal, which starts with the default branch taken in and compares every case.
- **On top by a merge, not a new branch.** The branch is never rewritten. Its tree has to be the fix applied to the default branch, or the pull request is refused, as before.
- **Which changes count:** the compiled folders, the goal's areas and the goals. A change of cases or of the program cannot break the step, and would cost a check after every discovery.
- **One merge at a time.** The look and the merge belong together, so a loop holds a lock of the machine for both. A person or another machine can still merge in that second. The next step's check finds it.
- **Five moves at most** in one try. Then the pull request waits for the next thread.

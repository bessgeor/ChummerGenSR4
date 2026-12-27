# Design

- **A clone, not a worktree.** Threads make branches and worktrees, and the database, the output and the program belong to a folder. A clone has all of that apart, and GSD Path, the engine to come, keeps its state in the folder, too.
- **A round is a process.** The loop beside ends its process after each thread, as a loop does for its supervisor today. Nothing runs in the folder then, so it can take in the default branch, a new program and new packages.
- **Choosing apart from running.** `goal-folders.ts` says which goals go where, `beside-goals.ts` runs them. Priorities can later replace the first alone.
- **A file is the claim.** It is written before the folder is made. The supervisor looks only while a thread of the loop runs, and looks at that thread again after it wrote the claim. The loop chooses only between two threads and leaves claimed goals out. So both never take the same goal.
- **Areas decide what may run together.** The one approved first gets the files. A goal that has to wait for files also keeps them from the goals after it, so it is not overtaken for ever.
- **What stays the loop's own:** goals that find cases, since all cases are in one registry; tuning, self-repair and abilities, since they change the program for all.
- **Failures.** The supervisor's repair works on the loop's folder. A loop beside is tried again after an hour, three times at most.

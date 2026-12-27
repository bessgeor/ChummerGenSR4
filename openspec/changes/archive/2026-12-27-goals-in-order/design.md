# Design

- **Chosen before each thread, not once.** A goal can be met, approved or changed while the loop runs. The thread's goal is written to `loop.json` before the thread starts, so a resumed loop keeps it.
- **Order by approval.** The date and then the number of the pull request that approved it: a person has decided both, and no file gets a new field. Milestone 6 adds priorities.
- **A goal is left, not failed.** The loop leaves a goal exactly where a loop with `--goal` would end. It does not take that goal again, or two goals it cannot meet would take turns without end. A new loop tries it again.
- **Patience counts per goal.** Threads for an earlier goal say nothing about the next one. Without `--goals` no iteration names a goal, and all count as before.
- **A thread that waits for coverage still covers by itself with `--goal`.** For any other goal in `after` the start is refused, since a thread takes the steps of one goal only.
- **`--goals` refuses `--case` and the like from the start.** With `--goal` they are refused while a coverage goal is due. With `--goals` one can come due at any thread, and the loop would stop there.
- **One goal at a time.** Ready goals side by side are a change of their own.

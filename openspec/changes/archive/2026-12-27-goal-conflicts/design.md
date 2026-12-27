# Design

- **After the goal's own measure and before the tests.** The measure takes a second, and a step that breaks a met goal needs no test run.
- **Blocked only when each of the threads ran into it.** One refused step says little: another plan may do without. A thread that failed for another reason shows that the met goal is not what stands in the way.
- **The record names both goals with the hash of their files.** Any change a person makes to one of them lifts the block without another command. Deleting `out/workflow/goals/<goal>-blocked.json` has the goal tried again.
- **Asking is a line, not a stop.** The decision in `loop.json` and the goals' states at each start say that a person has to decide. The loop does not wait for the answer.
- **`--goal` still works on a blocked goal**, since a person named it.
- **A fix of a difference is not measured this way.** Such a fix comes before the first step of a goal. CI refuses its pull request if it breaks a met goal.

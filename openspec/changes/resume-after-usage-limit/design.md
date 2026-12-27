# Design

- **Finished jobs are read, not run.** The attempt runs through its steps again after the wait. Each job asks first whether the attempt has its record, and if so gives the recorded answer. The order of the steps stays in one place, for single tries, planned tries and any number of rounds.
- **The state holds IDs and commits.** The checkpoint gets the attempt's number, the IDs of its finished jobs, what each developer left as a commit, and the used part of the deadline. The answers are in the store already.
- **The stopped job's edits are dropped.** They are half of an answer nobody gave. After each developer's job the worktree is saved as a commit beside the branch; the branch names it while the attempt waits, so that git keeps it.
- **Not a wait inside the job.** That would be shorter, but a loop that is restarted during a limit of hours or days would lose everything, and pausing the loop would wait for the limit.
- **A wait inside the job for work on the program.** That work keeps no state between its jobs, so a restart ends it today for any reason. The wait ends at a stop request.
- **IDs.** The record that later steps look up (labels, the fix's evidence) is the one that finished, so the stopped one takes the longer ID. A run that is killed after it went on may leave a finished job the checkpoint does not know; its record is moved aside, not overwritten, because the retros count every job that ran.
- **A try that was built already is built again** when a limit stopped another try. It costs no model time, and its folders are gone.
- **The goal loop** had no such bug: its state is saved after every job.

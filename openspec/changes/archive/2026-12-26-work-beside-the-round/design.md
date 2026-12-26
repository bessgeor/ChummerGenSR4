# Design

- **One job beside the thread, not a second loop.** Two loops would write the same case files and ask for the same screen.
- **In the supervisor's process.** It already runs this work between two threads, outlives them, and is the only writer of `out/self/abilities.json`. The thread stays in its own process.
- **The checkout is the thread's.** The work uses worktrees and commits without a branch of the checkout. The one step that changes the checkout, taking in a merged or newer program, stays between two threads, which is also when the loop's process loads it.
- **An own build of the app for trials.** A thread builds `out/candidate/` when it starts, which could meet a trial that copies it. No ability changes the app, so one build does for all trials of a try.
- **Model cap by locks.** Each place is a file lock of the operating system, as `run.lock` is, so a killed process gives its place back. The thread's jobs usually come first when both wait, since a thread's next job takes a place at once and the other process looks once a second.
- **Little room in the subscription**: the work goes back between the threads, where the daily limits hold it.
- **Rest of an hour** after work that was cut short, so that a broken network or lane does not use up a day's tries within minutes.
- **Not done:** scenarios of the next thread written ahead, which is a change of its own.

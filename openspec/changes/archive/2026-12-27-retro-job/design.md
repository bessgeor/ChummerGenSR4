# Design

## Decisions

- **The program counts, the model reads.** Totals and a table of the runs are worked out by the program: status, time, cost, the short parts of the answer, labels, the jobs after it, and what became of the work it belongs to. The job gets the newest 100 runs at most in the table and 8 in full with their logs, up to half of them runs that went wrong and the costliest first. Reading every log would cost more than the retro can save; reading only failures would show no pattern that succeeds at a high price.
- **A pattern is checked against the whole table.** The prompt asks for it, and a finding has to say in how many runs it holds.
- **Copies, not paths.** The job gets copies of the chosen records and logs in its own folder, which is removed afterwards. It cannot look around in the store or in thread folders.
- **Hidden subjects stay hidden.** Tuning tests hypotheses, challenges, ranks and scenarios on one half of their subjects. A retro sees no record of these kinds from that half, neither as a run nor as what followed one. The logs of other kinds, such as a repair, may quote a hypothesis of that half, but those kinds have no exit to tuning.
- **Findings are data, not actions.** Each keeps the runs, the reason for each, its extent, its exit and a proposal, in no tool's format, so whichever tuning tool is chosen can read them. A job kind that no eval measures has no exit to tuning; a change of its prompt is tooling debt for a person.
- **The program checks what it can.** A finding that names a run the table does not have, or an exit the job kind does not have, makes the answer invalid. Whether a finding is true is for the exits to test.
- **What a new job kind leads to must be stated.** `followedBy` lists the jobs after each kind, and the code does not compile while one is missing.
- **The next retro starts where the last one ended.** `retro.json` keeps the time of the last run it took and the runs that had not ended, since those finish their course later.
- **Trials leave no trace.** A retro with another model, a time limit or other code is marked, and neither counts nor later retros use it. With a time limit it sees no job, outcome or retro from after that time, and takes runs whose work still goes on.
- **Existing tools.** Inspect Scout (MIT) reads agent logs with a model, but needs Python and an API key, and it reads one log at a time without what followed. It is the first to try if this job misses what logs show.
- **The model is the one for hypotheses,** the strongest of the harness's roles, as few retros run. A trial compares it with the reviewers' model.

## What proves it

Tests with made-up records and a scripted agent prove the choice of runs, the job's folder, the hidden half, the checks of an answer and the record. Whether a retro finds real problems is shown by a trial on runs from before two known fixes, which needs the owner's records.

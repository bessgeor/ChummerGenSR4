# Design

## Decisions

- **A new run of the CLI for each answer.** Jobs save no session, so the next run gets the whole prompt again, the refused answer and the reasons.
- **Read-only jobs only.** A writable job changed its files already; a second run would work on top of them.
- **Only answers that were judged.** A missing answer, an image that was not opened, a refusal by the model and every other failure stay as they are.
- **A further run that times out or crashes changes nothing.** The job keeps its refused answer, so it alone fails. A usage limit is passed on, because the callers wait for its end and run the job again.
- **One result.** Usage and duration are those of all runs, each run has its own log, and the time limit covers all of them.

## Risks

- Eval runs on the CLI made before this change gave one answer for each sample. Compared with later ones they look worse than they were; both sides of a comparison should be made after it.
- A job whose answers stay wrong costs up to three runs of the subscription instead of one.

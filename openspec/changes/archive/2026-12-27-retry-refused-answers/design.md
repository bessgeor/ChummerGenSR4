# Design

## Decisions

- **A new run of the CLI for each answer.** Jobs save no session, so the next run gets the whole prompt again, the refused answer and the reasons.
- **Read-only jobs only.** A writable job changed its files already; a second run would work on top of them.
- **Only answers that were judged.** A missing answer, an image that was not opened, a refusal by the model and every other failure stay as they are.
- **One result.** Usage and duration are those of all runs, each run has its own log, and the time limit covers all of them.

## Risks

- A job whose answers stay wrong costs up to three runs of the subscription instead of one.

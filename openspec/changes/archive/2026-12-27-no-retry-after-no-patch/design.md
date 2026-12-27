# Design

## Decisions

- **The answer is told by its reason.** An attempt keeps a stage and a reason; both writers and readers of `no_patch: ` now use the same function. Threads stored before read the same.
- **Several tries.** Each has its own hypothesis or luck, and a next attempt sees all their patches, so only an attempt without any is final.

## Risks

- A second job might have found a patch by chance. The next thread that meets the difference diagnoses and repairs it anew.

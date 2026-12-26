# Design

## Decisions

- **CI is the judge of window tests.** Its screen is used by nobody else and has one known size. The loop's machine finds most failures sooner, so they go back first, and a pull request with one that is left says so. No merge gets easier: CI still has to pass, and somebody else merges.
- **Twice.** The first failure is often the change's, and the second shows whether the answer helped.
- **Names only.** A message of a window test may hold the title of whatever the person has open, so it goes to the developer and stays on the machine; the pull request is public.
- **The developer's branch is what is left.** It is the loop's own and holds the last round, also of a revision made before this change. It counts only while it lies on top of the proposal's commit, which a pushed revision ends.
- **Judged like any other round.** What was left passes the rules, the review, the checks and the trial again, and its tests are compared with the open proposal's, not with the leftover's. It does not run before its review.

## Risks

- A leftover on a wrong path is gone on from, too. The developer is told why it did not pass.

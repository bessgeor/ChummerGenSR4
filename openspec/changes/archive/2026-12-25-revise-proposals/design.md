# Design

## Decisions

- **A further commit, no new pull request.** What was said stays beside what answers it, and nothing is force-pushed.
- **A comment is enough.** Any comment by a member of the repository is told to the developer, once; one whose job or machine failed is told again. A comment that asks for nothing costs one job, which answers that nothing has to change.
- **The log's end up to the last error** is what the job gets. It comes from a machine that ran the change, so it is marked untrusted.
- **Its own tests are protected too.** The simplest way past a red test is to remove it. Against the first version, every case has to stay with its assertions; the reviewer also sees what was said and what changed since, and is asked whether the change answers it or hides it.
- **Limits.** Three revisions a day, and four in a row for CI alone; then a person has to say something. A revision that a usage limit or the network ended is tried again within them.
- **The trial runs again**, on the lanes the loop may use, so a pause holds a revision too.

## Risks

- The supervisor of a running loop keeps the program it started with, so a change of `workflow/src/self/` works only once the loop was stopped and started again.
- A test that fails now and then in CI leads to a revision, not to a new run.
- Proposals for a failure (`loop-proposal/self-…`) are not revised yet, and neither is one that conflicts with the default branch.

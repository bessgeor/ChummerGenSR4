# Design

- **Where the approval lies.** In the goal's own file, which lies outside every area an agent may change and is changed
  only by a person's pull request. So merging that pull request is the one approval, and there is no second store. The file
  is read from the thread's repository, not from the engine's project, where agents work.
- **What it covers.** The goal's file without the approval itself, `INTENT.md` (what is wanted) and `SYNTHESIS.md` (the
  directions chosen in Decide). The plan is left out: AI approves it. Line ends don't count, because a checkout on Windows
  changes them. Any other change does, even of a note, since a program can't tell which words matter.
- **When it is compared.** Before the tasks of a wave or a repair start, and before the engine calls the build complete.
  Tasks that already run finish first; nothing of them counts before the next comparison.
- **A gap is a wait, not an end.** The graph stays at its step, as after a check that could not run, and `needsApproval`
  tells the caller to ask a person.

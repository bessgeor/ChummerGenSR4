# Build tools while the default branch is newer

Origin: explicit

## Why

A tool was not started when the default branch held a newer program than the running one, and all work beside the threads
then rested for an hour. The harness is merged several times a day, while a thread takes hours, so the loop could not start
its first tool. The rule was copied from the abilities.

## What Changes

- A tool is planned, made and checked from the newest default branch, whatever program runs.
- It is still refused when somebody edited the program in the checkout, now compared with what the checkout last took in.
- It waits when the default branch changes the packages, since its checks use the installed ones.
- Work that waits for a newer program to be taken in stops only its own kind until the thread ended. The hour of rest stays
  for what the machine, a job, git or GitHub cut short.

## Impact

- Affected specs: `reflection`, `self-repair`.
- `workflow/src/self/build-tool.ts`, `workflow/src/loop-driver/beside-round.ts`. What may be in a tool, its review, its
  checks and who merges it stay the same.
- Takes effect after a restart of the loop's supervisor.

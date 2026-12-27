# Build the engine's tasks with the harness's rounds

Origin: explicit

## Why

GSD Path starts a command for each task of a plan. This command has to be the harness's own develop, check and review
rounds, which stay the only ones. A task's work costs model time, so a usage limit or a restart of the harness must not
throw it away.

## What Changes

- A small program becomes the command per task. It hands the task to the running harness and waits for the answer.
- The harness builds the task with the phases of a goal's step: develop, check and review, with the same prompts, rules
  and limits. Every finished round is a checkpoint.
- A usage limit makes the task wait inside the harness. A harness that stops leaves the task waiting in GSD Path, without
  using up a try, and the next one goes on after the last finished round.
- A task's change of a file that the task does not name goes back to the developer before the review, since GSD Path
  would refuse to take it in.
- The check of the task format in CI uses the installed package instead of its own download.

## Impact

- Area: only the harness. Nothing in the loop starts the engine yet, so no goal is worked on or judged otherwise.
- No prompt changes.
- Evidence: tests with scripted agents, and a test in which the real GSD Path has two tasks built and lands them, on
  Linux and in CI on Windows.

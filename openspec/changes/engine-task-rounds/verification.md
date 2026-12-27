# Verification

Tested on Linux, Node 22, git 2.43 or newer and Python 3. The same tests run in CI on Windows. All agents and builds are
scripted; no model ran.

- **The rounds** (`gsd-path-rounds.test.ts`): a task that a review sends back once ends after two rounds, with its change
  in the engine's folder, unstaged. A task stopped during its review runs only the review again. One that had ended and
  was not taken in is handed over again without a job. On a newer commit its work goes on, and on a clashing one it
  starts over. A usage limit waits once and repeats only the stopped job. A file the task does not name goes back before
  the review. A task given up is blocked with its reason, and its next try starts over.
- **The engine** (`gsd-path-desk.test.ts`): the real GSD Path 1.7.1 has two tasks built. One lands, the harness stops
  during the other, GSD Path keeps it as a question with no try used, and after the answer it is built in the same folder
  from the same commit and lands. A killed command ends its work, and a second one waits for that end. A failure of the
  harness and a missing harness leave the task waiting.
- **Line ends** (`gsd-path.test.ts`): a file with CRLF is taken in as it is, although the repository sets
  `core.autocrlf`.
- The tests of the goal's steps and of the planner in `ci/` pass unchanged.

## Not verified

- Real models as coders under GSD Path. A test on the user's PC is agreed and waits for a break of the loop.
- The loop that starts the engine; it is a later change.

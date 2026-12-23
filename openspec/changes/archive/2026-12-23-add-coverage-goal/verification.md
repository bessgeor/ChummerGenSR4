# Verification

## Fixture-tested

Run on Linux; CI runs the same tests on Windows for the pull request.

| Command | Result |
| --- | --- |
| `dotnet test parity/tests/Parity.ModelReach.Tests` | 5 passed |
| `node --import tsx --test` on `coverage-goal`, `goal-loop`, `goal-graph`, `goal-rules`, `graph` | 11, 6, 18, 14 and 39 passed |
| `node --import tsx --test workflow/tests/*.test.ts`, before the review's fixes | 1000 run, 995 passed, 2 skipped, 3 failed: tests that need Windows or another git and fail without this change too (`agents` CLI name, `eval-certificate` path, `git-integration` rebase without a conflict) |
| `npm run ci:test`, `npm run contracts:check`, `npm run workflow:typecheck`, `npm run openspec:validate` | passed |

The measurement runs against capture runs written by the tests: what matches, what differs, actions whose next capture differs, a stopped measurement, changed source, overlay and tool, and a character saved otherwise. Whole threads show that a held goal starts no job and that a met one takes its first step. The rule that a held thread discovers beside a remaining difference is tested on its own, not in a whole thread.

An independent review reported 11 problems. The loop could end at the first difference that no repair fixed, and an action counted although the capture right after it differed; both are fixed and tested, as are the others that the design does not list as risks. A second review of those fixes found that a remaining difference could then admit new scenarios for ever, that proved messages behind a dialog raised the share of messages, that the loop ended after a fix it had not merged, and two specs that still forbade discovery beside a difference; these are fixed too, the first and third with tests.

## Live

- `Parity.ModelReach` on a build of the current `Core/`: 686 methods note their runs. A program made the runtime compile every method of the library before and after: 2,037 each time, with the same 26 that this platform does not support.
- The current source has 1,982 controls, 718 actions and 41 messages that the goal counts. The newest finished thread on the desktop had 1,357 of the controls on screen and had done 94 of the actions. How many of those matched the released app, and the methods, are known after the first measurement.

`bin/ChummerGenSR4.exe` was not run, and its hash is the recorded one.

## Unverified

- The instrumented library inside the app on .NET Framework, its effect on start-up time, and whether every desktop lane can write the notes.
- How long the first measurement takes.
- Whether discovery can reach the percentages. If it cannot, the loop ends and lists what is missing.

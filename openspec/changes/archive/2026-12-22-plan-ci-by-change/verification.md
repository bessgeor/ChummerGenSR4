# Verification

## Commands and results

| Command | Result |
| --- | --- |
| `npm run ci:test` | 18 tests, 18 passed. |
| `node ci/run-tests.mjs <folder> <every workflow test file>`, 16 at a time, on a developer machine | 81 of 81 test files passed in 3 min 33 s. |
| `node ci/coverage.mjs <folder>` on that run's output | 98.1 % (25227 of 25727 lines), from 81 of 81 test files. |
| `npm run contracts:check`, `npm run contracts:test`, `npm run workflow:typecheck`, `npm run openspec:validate`, `npm run fixes:validate` | Passed. |
| 20 test files, among them every declared one, run with the file reads of the test process recorded | Every folder read in the checkout outside `workflow/` was one the planner reaches or `CHECKOUT_READS` declares. Reads by child processes were not recorded. |

What the planner picks for a change of one file:

| Changed file | Jobs | Workflow test files |
| --- | --- | --- |
| `Core/Character.cs` | dotnet | 5 of 81 |
| `workflow/src/triage/clusters.ts` | typecheck | 49 of 81 |
| `workflow/src/fixes/fix-archiver.ts` | typecheck | 62 of 81 |
| `openspec/config.yaml` | specs | 0 |
| `README.md` | none | 0 |

## Review

An independent review of the pull request found that a C# test compares the canonical hash in `AGENTS.md`, while a change of that file planned nothing. It now runs the .NET job. Also changed after the review: a new base branch starts a run, a re-run of an older commit on `master` and a push after a failed scheduled run run everything, and a failure of the coverage report cannot fail `gate`.

## Live evidence

[Run 50894857511](https://github.com/bessgeor/ChummerGenSR4/actions/runs/50894857511) of the pull request planned everything, because it changes the workflow file. Every job ran and `gate` passed, 4 min 23 s after the first job started. The last run of the old job on `master` took 13 min 54 s.

| Job | Result | Seconds |
| --- | --- | --- |
| plan | passed | 23 |
| typecheck | passed | 27 |
| contracts | passed | 41 |
| specs | passed | 28 |
| workflow 1 to 4 | passed | 217, 180, 129, 191 |
| dotnet: the app and the parity tools built, 338 and 40 C# tests passed, none skipped | passed | 143 |
| gate | passed | 17 |

`bin/ChummerGenSR4.exe` was not started. The build of the app on GitHub printed its SHA-256 before and after, both `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

## Unverified

Only fixture tests cover these until they happen on GitHub:

- a run in which `gate` fails, or in which only some jobs are planned;
- the plan of a push to `master` from the last passing run, and the scheduled full run;
- the label `skip-ci`;
- a run for a pull request from a fork.

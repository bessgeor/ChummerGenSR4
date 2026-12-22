# Verification

## Fixture-tested

Run on Linux; CI runs the same tests on Windows for the pull request.

| Command | Result |
| --- | --- |
| `dotnet test parity/tests/Parity.ModelClosure.Tests` | 24 passed |
| `node --import tsx --test` on `goal-rules`, `goal-loop`, `goal-graph` | 13, 4 and 17 passed |
| `node --import tsx --test workflow/tests/*.test.ts` | 984 run, 978 passed, 2 skipped, 4 failed: `graph` lacked the new node in its list (fixed, 39 of 39 passed after it), and three failures that need Windows or this container's git and also occur without this change (`agents` CLI name, `eval-certificate` path, `git-integration` rebase without a conflict) |
| `npm run ci:test`, `npm run contracts:check`, `npm run workflow:typecheck`, `npm run openspec:validate` | passed |

The whole threads in `goal-graph.test.ts` run the real graph, git, worktrees, merges and records with stand-in agents, builds, captures and test runs. They cover an accepted step from its plan to its merge, every way back to the developer, a step that is given up, an audit that refuses, a usage limit, a killed job's worktree, a test that overwrites a tracked file, and an accepted step that does not merge.

Two independent reviews of the change reported 20 problems. All are fixed, and those with a scenario in the tests above are covered there. The first review overwrote the released app in a test repository through a test build, and the second deleted one through a checked-out step branch; both are now tests.

## Live

- `Parity.ModelClosure` on a build of the current `Core/`: 97 types reached from `Chummer.Character`, 755 forbidden uses, .NET Framework 4.8.1. That is where the goal starts.
- A test that never ends, run with the flags and package versions the loop uses, was stopped after the limit and named in the sequence file. Its program outlived the run on Linux, which is why the loop stops it.

`bin/ChummerGenSR4.exe` was not run, and its hash is the recorded one.

## Unverified

- A real step: no model job of this stage, saved character comparison or build of a step has run on a desktop yet. The first loop with `--goal character-model` is that test.
- Stopping left-over test programs on Windows and on a second desktop lane.
- How long a step takes; about three hours is an estimate from the length of the full comparison.

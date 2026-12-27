# Verification

## Tests

- `npm run ci:test`: 44 pass, 0 fail. `change-origin.test.mjs` makes repositories with git and covers: the trailer among others, a missing, unknown, doubled and misplaced one, commits from before the rule, a stacked branch with the default branch merged in, a proposal fixed in a later commit, archived and removed, and the warning on `loop-…`. `gate.test.mjs` covers the job `origin`.
- `npm run workflow:typecheck`: passes.
- The 14 workflow test files that reach the changed commits (publication, self-repair, abilities, promotion, tuning, goal, fix changes): 194 pass, 0 fail, on Linux. Their stand-in for GitHub refuses a pull request whose head lacks `Change-Origin: evolution`. A test for a goal step's message was added after that run and passes.
- `npm run openspec:validate`: 27 passed. `node ci/app-lines.mjs`: no line of the app's code.
- `npx openspec instructions proposal --change mark-change-origin` shows the new rule.

## Against the open pull requests

- `node ci/change-origin.mjs` with this branch's commits as the default branch's, run for the heads of the pull requests 143, 202, 210, 231, 232, 235, 238, 239, 247, 248 and 249 that are open: no problem and no warning.

## Unverified

- The job on GitHub, until this pull request runs it.
- A running harness: its first pull request after the restart has to show the trailer, and one pushed before it only a warning.

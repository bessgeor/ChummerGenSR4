# Verification

All on Linux with fake agents.

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `open-findings.test.ts`: 5 tests of what stays open and for how long.
- The tests of self-repairs, abilities, work beside a round, goals, repair tries, the shared rounds and the app's names: 139 of 139 pass (with the 5 above), and no existing test was changed.
- **Same behaviour.** 45 random runs went through the old code (`bc7b7b0`) and the new: a repair, a revision, and a revision that goes on from one that was left, each with up to 6 rounds in which jobs fail, change nothing or touch what is out of reach, reviews refuse, and the checks, the generated code and the use in the app fail. Every prompt, check, log line, record of what is open and result was written down: 1,034 lines, the same in both. 11 of the runs ended in a change, 28 used up their rounds and 6 ended with a review that failed.

Not verified: a live model and a real repair of the loop. The whole suite runs on Windows in the pull request's CI.

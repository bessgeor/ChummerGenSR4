# Verification

All on Linux with fake agents, at master `e834f0d`.

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `develop-review.test.ts`: 9 tests, one or more for each rule of the rounds, pass.
- The tests of repair, goals, widening, self-repair, abilities and the app's names: 236 of 236 pass (with the 9 above), and no existing test was changed.
- **Same behaviour.** 44 scripted runs, 21 of the repair and 23 of the goal stage, end in every way the rounds can end. A recorder wrote down each model job (prompt, model, folders, limits), each eval record, each log line and the end state. Master and this change recorded the same 735 lines (SHA-256 `6fbd4556…`, with folder names, thread IDs, commit and context hashes and durations masked). The recorder and the runs are on the branch `prototype/shared-develop-review`, in `workflow/prototypes/shared-block/`. In the trial they found two errors that were planted in the block.

Not verified: a live model, a real screen and a live loop. The whole suite runs on Windows in the pull request's CI.

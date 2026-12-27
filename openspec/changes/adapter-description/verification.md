# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- Every changed prompt line was evaluated before and after the change, with the same stand-in values for what a job fills in, and the texts were compared: the same in all eight files (`diagnosis/prompts.ts`, `discovery/prompts.ts`, `goal/goal-prompts.ts`, `repair/plan-prompt.ts`, `repair/repair-prompt.ts`, `self/ability-prompts.ts`, `self/self-prompts.ts`, `tuning/propose.ts`). No prompt version was changed.
- `adapter.test.ts` (4 tests) passes: the sentences are what they were, in the diagnosis prompt's first line and its line about the snapshot and in the tuning prompt's first line; a text of two lines and an unknown text are setup errors.
- The workflow's tests ran on Linux: 1,136 of 1,144 pass, 2 are skipped, and the same 6 fail as on `master` (00f2d96), each on a Windows path or program. No existing test was changed.
- Not verified here: the tests on Windows, which CI runs. No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.

# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- The rank, scenario, diagnosis, repair, plan, subtask and tuning prompts were rendered with the same stand-in inputs from `master` before the adapter held any prompt text (6b2db3a) and from this change, and compared byte for byte: the same. No prompt version was changed. The prompts of self repairs and abilities list the same files as before.
- `adapter.test.ts` (4 tests) passes: the new values are what the code held, the two sentences of the discovery prompt are what they were, and a save proof that does not save or does not end with a capture is a setup error.
- The workflow's tests ran on Linux: 1,136 of 1,144 pass, 2 are skipped, and 6 fail, the same number and kind as on `master`: one of the agents' tests, three of the composed workflow, one of the certificates' options and one of the git integration, each on a Windows path or program. No assertion of an existing test was changed besides the adapter's list of values.
- Not verified here: the tests on Windows, which CI runs. No live run was made, and `bin/ChummerGenSR4.exe` was neither started nor touched.

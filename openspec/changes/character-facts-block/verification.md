# Verification

Tested on Linux with Node 22. The same tests run in CI on Windows before the merge.

- **The same facts**: the old reader and the block gave the same JSON text for all 20 files in
  `parity/fixtures/characters/`, in one run of the block that took 98 ms. Three of them, in both encodings, and the
  characters with optional rules are held to written facts in `workflow/tests/project-characters.test.ts`.
- **Failures**: files without an element, with a wrong number or flag, or with a missing settings file are one setup error
  that names each (same file). A reader that fails, gives no facts or facts of fewer files, and a project without a
  reader are setup errors (`workflow/tests/fixture-facts.test.ts`). Discovery stops before any build or job
  (`workflow/tests/discovery-aim.test.ts`).
- **Prompts**: the test that holds the text of discovery's prompts passes unchanged.
- **Reach**: the reader is on the list of repairable files; a file that a judging block uses is not
  (`project-characters.test.ts`, `block-lists.test.ts`); the list of blocks is in nobody's reach.
- **Names**: `workflow/tests/app-names.test.ts` passes without its exception.
- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass. `npm run workflow:test` passes
  1,342 tests; 7 fail on Linux, and the same 7 fail there without this change.

## Not verified

- A discovery of the live loop with the block. The loop's next discovery after loading this shows it.
- A repair of the reader by the loop itself.

# The reader of character files becomes the project's own block

Origin: explicit

## Why

One file of the harness was code for Chummer alone: the reader that tells discovery's jobs what a character file says.
It moves to the project's folder as the first block of a repository, so that the harness's code holds nothing that is
only true of this app, and the contract for blocks is tried with a real one.

## What Changes

- `workflow/src/discovery/character-facts.ts` becomes `workflow/blocks/character-facts.mjs`, a program of its own that
  `workflow/blocks/blocks.json` lists for `read-fixtures`. It reads the same facts.
- Discovery asks the project's block for the facts and passes them on without knowing their names.
- The harness may still repair the reader. George allowed that for every block of a project that judges nothing; one
  that judges can only be proposed.
- The prompts of repairs, proposals and abilities list the reader under its new path.

## Impact

- Area: the harness (`workflow/src/`, `ci/`) and the project's folder. No change to the app or to what judges the work.
- Prompts: one path in the list of files a self-repair, a proposal and an ability may change. Discovery's prompts stay
  the same, letter for letter.
- Evidence: the old and the new reader give the same text for all 20 characters, and tests on Linux and Windows.

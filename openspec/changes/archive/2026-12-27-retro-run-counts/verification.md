# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-counts.test.ts`: the order of retros; what counts and what does not; a new prompt version, a new model, a tuning and a kind with two prompts; runs whose work is open, ended or cut off; the ends read from thread documents and from `out/self/`; the command's lines and its refusals.
- The command, run on a SQLite store with seven made-up records, two of them from today without an end: 5 of 7 count and a retro is due. Without a store it is a setup error with status 3.
- The full test suite runs in CI on Windows.
- Not verified live: the counts on the owner's machine.

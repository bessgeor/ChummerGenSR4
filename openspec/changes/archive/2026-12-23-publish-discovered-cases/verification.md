# Verification

- `npm run workflow:typecheck` and `npm run ci:test` pass. `npm run workflow:test` on Linux: 1,009 of 1,017 passed and 2 were skipped before the review's changes; the 6 failures need Windows and are the same on `master`. The changed test files pass after them; CI runs the tests on Windows.
- `case-publication.test.ts` runs the real git commands against a bare `origin` and a stand-in for the GitHub CLI: two discoveries in order, a default branch with another machine's cases, a replaced source, private data, a failed `gate`, a timeout, an interruption, a foreign push, a closed pull request, removed cases, a registry that changed between two tries, and a fix that still waits for CI.
- `committed-cases.test.ts` passes on the 121 committed cases.
- The last five discoveries were taken out of the committed files and added again one by one with the publication's code: all three files came out byte for byte as they are committed.
- Not verified live: a loop that pushes, opens and merges such a pull request on GitHub.

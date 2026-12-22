# Verification

- `npm run workflow:typecheck` passes, and `npm run workflow:test` passes with all its tests.
- `fix-publication.test.ts` runs the real git commands against a bare `origin`, and a stand-in for the GitHub CLI: fixes merged in order, a failed `gate`, a timeout, an interruption, a foreign push, a fork, a closed pull request, a conflict and files outside the allowed folders.
- `fix-evidence.test.ts` covers the description. The description was also printed for the fix a real thread had accepted.
- The two read-only GitHub requests, the repository's default branch and a commit's `gate` runs, were made against the real repository and answer in the expected shape.
- Not verified live: a loop that pushes, opens and merges a pull request on GitHub.

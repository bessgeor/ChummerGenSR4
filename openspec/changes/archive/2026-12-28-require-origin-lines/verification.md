# Verification

- `npm run ci:test`: 56 pass, 0 fail.
- The new check on pull request 285 (b2b88926), the restarted loop's first: passes, its commit and its proposal are marked.
- The new check on 8e5a82be, cases that the loop published without the trailer on December 28, 2026, before its restart: fails and names the commit. The old check passed it with a warning.
- `case-publication.ts`, `fix-publication.ts`, `goal-publication.ts`, `tuning-publication.ts`, `program-version.ts` and the three publications in `workflow/src/self/` add the trailer, by reading them.

## Unverified

- A pull request with ordinary cases by the restarted loop: none was made yet.

# Verification

- `npm run workflow:typecheck`, `npm run ci:test` and `npm run openspec:validate` pass.
- `tuning-publication.test.ts` runs a whole automatic tuning with stand-in agents, then publishes it to a bare `origin` with a stand-in for the GitHub CLI: activated, not taken, reverted, rolled back before and after its publication, closed by a person before a later trial, a later activation and rollbacks, a closed rollback, one undone on the default branch, after another checkout's trial, waiting for CI, refused by CI, reaching for another file, private, and with files that do not hold together. It also checks what CI accepts of the committed files.
- `loop-driver.test.ts` shows the publication of a loop's last tuning.
- `committed-tuning.test.ts` passes on the repository, which holds no tuning yet.
- `case-publication.test.ts` passes after its git steps moved to `own-branch.ts`; the publication of fixes is unchanged. CI runs all tests on Windows.
- Not verified live: a tuning by real models, and its pull request on GitHub.

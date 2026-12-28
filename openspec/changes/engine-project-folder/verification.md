# Verification

Tested on Linux, Node 22, git 2.43 and Python 3, with the real GSD Path 1.7.1. The same tests run in CI on Windows.

- `gsd-path-new-project.test.ts`: a folder starts from what origin has and not from a local commit, and is kept when opened
  again; a branch taken here or at origin is skipped; an interrupted start is made again; a branch with work is not thrown
  away; a repository that publishes `.project/` is refused.
- The other tests of GSD Path's phases, `npm run ci:test`, the type check and `ci/app-lines.mjs` pass.

## Not verified

- An origin that asks for a sign-in. GSD Path's scripts see a home folder of the harness's own, so git there finds a
  person's sign-in only through their git settings.

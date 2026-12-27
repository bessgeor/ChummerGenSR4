# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `widening-branch.test.ts`, with real git: changes of different lines merge with their line ends kept; the same line, a file added twice and a file deleted on one side and changed on the other conflict; an equal change leaves the tree.
- `widening-graph.test.ts`: two patches of one file are both promoted after four levels each; a conflicting one and one that is already in are rejected without a build.
- `fix-publication.test.ts`: of two fixes of one file, the one a person undid by hand is not published, the other is.
- Not verified live: a thread on the desktop with two such patches.

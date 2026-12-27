# Verification

Tested on Linux, Node 22, git 2.43 and Python 3. The same tests run in CI on Windows. The real GSD Path 1.7.1 lands and
reviews in a scratch repository; all agents, builds and captures are scripted. No model and no app ran.

- **The comparison** (`gsd-path-approval.test.ts`): an approval holds for the approved files, also with Windows line ends.
  It stops holding when the intent, the decisions or a note in the goal's file change, and holds again when the change is
  taken back. An approval of the measure alone does not hold.
- **The wait** (same file, with the real GSD Path): a goal that changes while the first wave is built stops the build
  before the second. The first wave's task stays done, and after a new approval the build goes on to its end. In this test
  the comparison's answer is scripted.
- The other tests of the build loop (3 pass), `npm run ci:test` (55 pass), `npm run workflow:typecheck` and
  `node ci/app-lines.mjs` pass.

## Not verified

- The approval given by a real pull request, and the phases before the plan. They come with later changes.

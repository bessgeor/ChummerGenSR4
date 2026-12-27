# Verification

Tested on Linux, Node 22, git 2.43 and Python 3. The same tests run in CI on Windows. The real GSD Path 1.7.1 starts,
lands and reviews in scratch repositories; all agents, builds and captures are scripted. No model and no app ran.

- **Waves in order** (`gsd-path-build-loop.test.ts`, 3 pass): three tasks in two waves are built. The first wave is reviewed
  as a whole, the second only checked, and GSD Path calls the build complete. The result holds the code of all three and none of the engine's records. A
  second start gives the same result without a job. A second-wave task that takes back one use which the first wave
  removed is refused. A task that is given up ends the build with its reason.
- **Repairs** (`gsd-path-build-repair.test.ts`, 3 pass): two tasks that the reviewer refuses only together get one repair
  of GSD Path for the files of both, and the second review passes. A second wave refused by its tests is repaired without a
  review of the whole. A wave that stays broken ends the build after the plan's reviews.
- **Stops** (`gsd-path-build-recovery.test.ts`, 4 pass): a harness stopped in a review goes on there without another round
  of that task's developer. A task whose programs were killed starts again and lands, alone and beside another. A lost
  capture run leaves the build where it is, and the next start checks again without a model job. This test failed until
  the inner graphs ran outside the outer one's context.
- **Files** (`gsd-path-files.test.ts`, 4 pass): task files with both kinds of line ends, repairs, whom a refusal is laid to,
  and a reviewer's command that fails for a commit without a verdict.
- The engine's other tests pass: desk 5, rounds 6, wave check 5.
- `npm run ci:test` (55 pass), `npm run workflow:typecheck` and `node ci/app-lines.mjs` pass.

## Not verified

- A build with real model jobs, builds and captures.
- A repair that has to change a file of an earlier wave: GSD Path allows only the files of the wave's own tasks, so such a
  build would end after its reviews.
- An intent with held-out edges or prohibitions, for which GSD Path may want evidence in the review. Plans of that kind
  come with the change that takes a goal from its intent to a plan.

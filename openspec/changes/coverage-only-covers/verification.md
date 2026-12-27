# Verification

## Fixture tests

- `npx tsc -p workflow` and `npm run openspec:validate` pass.
- The workflow's tests ran on Linux in three parts: 1,142 of 1,150 pass, 2 are skipped, and 6 fail for Windows paths or programs, as on `master`. The three of them that compose the workflow pass here once `LOCALAPPDATA` is set.
- `coverage-goal.test.ts`: the thread's own captures give the methods, and no build runs; a case that did not show the same twice runs once more, both sides live; a member is matched by name only when nothing else could be meant; the build is compared in every case, goes on after an interruption, and is held for a case, a saved character or a new member; the two records end with a changed goal file.
- `goal-graph.test.ts`: a covering thread starts no model job although a difference is left, and takes no step also when it meets the coverage goal; the waiting goal takes no step until the comparison finds nothing.

## Run with the real files, on Linux

- `placeOriginal` built the library, listed its 1,961 methods and made a copy of the released app that notes 4,364. Of the 1,731 methods and properties the goal counts, 1,660 (611 methods, 1,049 properties) are in the released app; 71 (53 and 18) are only in the build.
- Two copies made apart are byte for byte the same, so recorded captures can be reused. The copy keeps the original's Windows resources, header flags and stack size.
- `bin/ChummerGenSR4.exe` was read and not started. SHA-256 before and after: `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

## Not verified

- That the copy of the released app starts on Windows and shows what the original shows. Only a round on a desktop proves it. A copy that differed would count nothing, and one that did not note its methods is a setup error.
- How long the first round takes. Every case runs once in the copy, beside the stored pictures.

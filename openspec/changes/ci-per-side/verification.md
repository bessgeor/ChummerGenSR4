# Verification

## Rehearsed on Linux

Two clones of this branch in `/tmp`, `project` and `harness`, each cut to its side by `ci/one-side.mjs` (1649 and 971 files gone).

- **The harness alone**, for its sample project: of its 117 workflow test files 113 pass. In the other four fail the 6 tests that fail on Linux on master too (`agents` 1, `compose-workflow` 3, `eval-certificate` 1, `git-integration` 1). After master was merged in, the 11 files about goals, publishing and the loop driver passed again.
- **The project with the harness beside it**: its 11 workflow test files pass.
- `ci/app-lines.mjs project`, the type check and `ci/task-format.mjs` pass in the harness's folder.

In this repository `npm run ci:test` (55 tests), `npm run workflow:typecheck` and `npm run openspec:validate` pass, and `actionlint` finds nothing in `ci.yml`.

## On Windows

Only the pull request's CI shows the build of the app from two folders, the C# tests of both sides and the coverage share. `ci.yml` changed, so it plans everything.

## Not verified

- A pin that is another commit than the one under test, and a harness in another repository. Phase 3 rehearses that.
- The check of the met goals between two folders: no goal is met yet, so the job skips it as before.

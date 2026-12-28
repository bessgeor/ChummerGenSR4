# Get the harness ready for a repository of its own

Origin: explicit

## Why

The harness moves to `bessgeor/harness`. A rehearsal on a local copy with only the harness's files and history showed three places that still need both sides in one checkout: CI's planner and three of its tests, the checks of the loop's own changes, and the pin of the harness in the project's CI, which nobody would move when the loop improves itself.

## What Changes

- The planner takes the project from a second checkout (`--project`) and then plans only the project's jobs. In a checkout without a project it plans only the harness's.
- The check of the change origins reads another repository with `--repository`, and a project that names its harness knows the rule.
- `npm run ci:test` compares both sides when `HARNESS_PROJECT` names the project, and leaves out what needs a project when there is none.
- The checks of a repair, a proposal or an ability use the sample project when their source tree holds no project.
- A project in another repository can name the harness its CI fetches in `workflow/harness-version.json`. The loop moves it to the published commit it runs, by a pull request of its own that merges once the project's CI passed with that harness.

While both sides are one repository nothing changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-boundary`: the planner's two checkouts, the sample project for the checks of a change, and the harness's version in a project.

## Impact

- `ci/plan.mjs`, `ci/ownership.mjs`, `ci/test/`, `workflow/src/publication/program-version.ts` (new), `workflow/src/self/self-checks.ts`, `workflow/src/loop-driver/run-loop.ts`, `AGENTS.md`.
- No prompt and nothing in `parity/src/` changes, so no case is retaken.

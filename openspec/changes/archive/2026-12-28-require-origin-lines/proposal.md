# Require the harness's origin lines

Origin: explicit

## Why

CI only warned when a commit or a proposal of the harness did not say who decided it, because the running loop was older than the rule. The restarted loop writes the lines: pull request 285 has them in its commit and in its proposal. A warning that nobody reads would hide a later mistake.

## What Changes

- The job `origin` fails for a missing line on the harness's branches, too.

## Capabilities

### New Capabilities

### Modified Capabilities

- `development-process`: the check treats the harness's branches like any other.

## Impact

- `ci/change-origin.mjs` loses the option `--branch`; the workflow and `AGENTS.md` follow.
- A loop older than December 27, 2026 can no longer publish.

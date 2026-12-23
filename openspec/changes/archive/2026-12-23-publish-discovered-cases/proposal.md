# Proposal

## Why

With `--pull-requests` the loop publishes its accepted fixes of the app, but the test cases it discovers stay as uncommitted changes in the folder it runs in. They are lost with that folder, and nobody sees them.

## What Changes

- `--pull-requests` also publishes the discovered cases: after the fixes, each discovery's new cases become one pull request, and the loop merges it once CI's `gate` passed. The next one is opened only when the one before is merged or was refused.
- A case that may hold something private or names a character the repository lacks is kept back, with the reason in `loop.json`.
- CI checks the committed cases: they belong together, name characters the repository has, can run as one suite and hold nothing private.

Area: tooling only (`workflow/`, `ci/`). Evidence: tests over a real git repository and a fake GitHub, and the committed cases taken apart and put together again.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-loop`: publishing discovered cases.
- `development-process`: the loop's cases as pull requests without an OpenSpec change.

## Impact

- The loop waits for CI once more after a thread whose discovery admitted cases, some minutes.
- The first publication brings every case the folder has kept so far, one pull request per discovery.
- `parity/` files on the default branch change without a person's commit.

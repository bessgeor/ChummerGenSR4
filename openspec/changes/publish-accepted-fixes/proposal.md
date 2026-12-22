# Proposal

## Why

The loop merges a fix that passed its full check only into the local branch it runs on. A person has to push it, describe it and merge it.

## What Changes

- `npm run loop -- --pull-requests` publishes the loop's fixes after every thread: each fix gets a branch and a pull request of its own with the evidence of its thread and the model behind each step, and the loop merges it into the default branch once CI's `gate` passed for exactly that commit.
- The loop recognises the pull requests of its fixes, so it opens none twice, and tries what could not be merged again after the next thread.
- A fix that cannot be published or merged is recorded in `loop.json` with the reason and does not end the loop.
- Such a pull request needs no OpenSpec change.

Area: tooling only (`workflow/`). Evidence: tests over a real git repository and a fake GitHub.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-loop`: publishing accepted fixes.
- `development-process`: the loop's fixes as pull requests without an OpenSpec change.

## Impact

- Without the option nothing is pushed. With it the loop uses the GitHub CLI's sign-in and git's credentials for `origin`.

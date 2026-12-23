# Proposal

## Why

The loop tunes one of its own prompts and merges the result into the local branch it runs on. Like the discovered cases before, it never reaches the repository: the next checkout starts without the guidance and, worse, without the ledger of the test items that were used up.

## What Changes

- `--pull-requests` also publishes the tunings, after the fixes and before the discovered cases: each merged tuning becomes one pull request, which the loop merges once CI's `gate` passed.
- A tuning brings the files of tuning and nothing else. Its trial is always recorded; its configuration stays out when it lacks the measurement that allows it.
- A rollback in the loop's folder is published too.
- CI checks the same of the committed files, so a prompt in use always has its evidence.

Area: tooling only (`workflow/`, `ci/`). Evidence: tests that run a whole tuning cycle with stand-in agents and publish it to a real git repository.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `workflow-loop`: publishing tunings.
- `bounded-self-tuning`: what the committed files of tuning must show.
- `development-process`: the loop's tunings as pull requests without an OpenSpec change.

## Impact

- A change of a prompt in the code makes a committed configuration for it stale, and CI then fails until it is rolled back in the same change.

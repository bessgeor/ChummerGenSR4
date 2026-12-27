# Mark every change as evolution or explicit

Origin: explicit

## Why

The harness changes its own repository beside the people who work on it. Neither an OpenSpec change nor a commit says which of the two decided it. One log and one set of specs stay readable only when each change says so.

## What Changes

- `proposal.md` says `Origin: evolution` (the harness decided it itself) or `Origin: explicit` (a person asked for it) under its title.
- Each commit says the same in the trailer `Change-Origin`.
- CI fails a pull request whose new changes or commits don't say it. Commits made before the rule, or on a commit from before it, stay as they are.
- The harness writes both itself: the trailer in its commits, the line in its fix changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `development-process`: the two lines, their check and the gate.
- `fix-changes`: the line in a fix change's proposal.

## Impact

- Process: `AGENTS.md`, `openspec/config.yaml`, `ci/`, `.github/workflows/ci.yml`.
- The harness: the messages of its commits and `fixes/openspec/schemas/fix/`.
- Evidence: tests of the check on made-up repositories, tests of the harness's messages, and CI on this pull request.

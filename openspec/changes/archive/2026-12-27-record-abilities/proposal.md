# Record the harness's abilities and proposals in OpenSpec

Origin: explicit

## Why

An ability changes what the harness does, and the specs don't learn of it. A person has to write that text later, or nobody does. The harness's repairs have their OpenSpec change already.

## What Changes

- The developer job of an ability writes what the program now does as text for the specs. That of a proposal does when a requirement changes.
- OpenSpec checks this text before the paid review, by archiving it on a copy of the specs.
- The program writes the rest of the change, marked `Origin: evolution`, and commits it with the code.
- The change stays open in the pull request. Whoever merges it archives it.
- These files count toward no size limit.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: what a proposal and an ability may write, and what they have to.

## Impact

- The harness: `workflow/src/self/`, its reach and the prompts `self-v5` and `ability-v4`.
- CI's job `proposal`, which uses the same rules from `master`.
- Evidence: tests of a whole ability and a whole proposal with git and stand-ins for the models, the desktop and GitHub, one of them with the real OpenSpec CLI.

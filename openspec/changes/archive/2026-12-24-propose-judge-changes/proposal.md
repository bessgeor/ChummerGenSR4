# Propose changes to the code that judges the loop

## Why

Six of the eleven repairs people made in December were in the screenshot tool, which the loop may not touch because it judges the loop's work. Such a failure leaves the loop stopped with a reason and no fix. The owner decided on 24 December: the loop may propose such a change, and never merge it.

## What Changes

- When the cause of a failure lies in the code that judges, the loop writes the fix with a test as before, opens it as a pull request marked as a proposal, and stays stopped with a last line that names it.
- Nothing in the loop can merge it: every merge refuses a branch that is not one of the loop's own four kinds.
- A set of known differences runs in CI. The real capture runner and comparer must report each of them, and a proposal cannot change the set.
- CI checks a proposal's files and its new tests again, apart from the loop.
- Goals, existing tests, CI, packages, publishing and the self-repair itself stay out of reach, for proposals too.

## Capabilities

### New Capabilities

### Modified Capabilities

- `self-repair`: a cause in the code that judges becomes a proposal.

## Impact

- `workflow/src/self/`, `workflow/src/publication/pull-request-host.ts`, CI's jobs `proposal` and `gate`.
- New: `workflow/src/self/check-proposal.ts`, `parity/tests/Parity.KnownDifferencesApp/`, `KnownDifferencesTests.cs`, `known-differences.test.ts`.
- `npm run parity:test` shows the stand-in app's windows.

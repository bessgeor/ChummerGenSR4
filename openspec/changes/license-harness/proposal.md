# License the harness, and state the app's license

## Why

The repository is public but says nowhere what others may do with its code. Without a license nobody may use the harness, and a reader can't tell that the app, which others wrote, already has one: the GNU GPL v3.

## What Changes

- The harness (`workflow/`, `parity/` and their tooling) is licensed under the Apache License 2.0.
- The app keeps the GPL v3 its author published it under, now with the license text that the GPL asks to be passed on with it.
- `LICENSE.md` says which files belong to which and what neither covers: game content and OpenSpec's generated files. The README points to it.

This touches only documents. No behaviour changes, so there are no spec deltas; the evidence is a check of the texts, the app's published record and the harness's dependencies.

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

- New `LICENSE.md` and `LICENSES/`, and a section in `README.md`. A published license can't be taken back for the versions it covers, so a person decides the merge.

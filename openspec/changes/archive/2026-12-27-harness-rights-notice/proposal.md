# Say that the harness is not under the GPL

Origin: explicit

## Why

The repository is public but says nowhere what others may do with its code. A reader can take the harness for a part of Chummer, which its author published under the GNU GPL v3. It is a separate program, and its owner wants to choose its license later.

## What Changes

- `LICENSE.md` says that the harness is not under the GPL, that all rights are reserved and that no license for it has been granted yet.
- It says that the app is under the GPL v3, now with the license text that the GPL asks to be passed on with it, and which files belong to it.
- It names what belongs to neither: game content and OpenSpec's generated files. The README points to it.
- The CI planner knows `LICENSES/` as a folder that no test reads.

This touches only documents and one entry of the planner's list. No behaviour changes, so there are no spec deltas; the evidence is a check of the texts and the paths they name.

## Capabilities

### New Capabilities

### Modified Capabilities

## Impact

- New `LICENSE.md` and `LICENSES/GPL-3.0.txt`, a section in `README.md`, `ci/plan.mjs`. The owner approves the wording before the merge.

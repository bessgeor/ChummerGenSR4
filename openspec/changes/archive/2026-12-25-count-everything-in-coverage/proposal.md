# Count everything in the coverage goal

## Why

The coverage goal asked for less than 100 % and left out by itself what no case can do: menus, windows that no case opens, tooltips, messages beside a dialog, simple properties. So it could be met with much of the app never compared, and nothing said which abilities the cases lack.

## What Changes

- Every measure asks for 100 %. Tooltips and the character model's simple properties are measures of their own.
- What no case can reach yet counts as missing. `coverage.json` names it in `outOfReach`, by what the harness lacks.
- Only exceptions that a person agreed to are left out, each with its reason: the updater, three web links, the developers' test form, parts and members that nothing uses in the released app either. The separators inside three menus are put off, with what ends that.

## Capabilities

### New Capabilities

### Modified Capabilities

- `coverage-goal`: counts everything, names what is out of reach, and leaves out only agreed exceptions.

## Impact

- `workflow/goals/coverage.json`, `workflow/src/coverage/`, `workflow/src/inventory/tooltips.ts`, `parity/src/Parity.ModelReach`, `AGENTS.md`.
- The parity tools change, so the next run captures every case once more.

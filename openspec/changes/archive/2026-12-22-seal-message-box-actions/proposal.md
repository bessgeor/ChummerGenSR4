# Proposal

## Why

Diagnosis writes the expanded actions of each member case into the cluster's sealed context. The schema of a sealed action was a hand-written copy of the case file's action fields, and it was not extended when `answerMessageBox` and its `button` were added to the case file. A cluster with a member whose actions answer a message box therefore ends the run with `Unrecognized key: "button"` before any model job starts. The case file has such actions, so a run over it stops at diagnosis.

## What Changes

- The sealed action's schema takes its fields from the generated contract of the case file (`CaseActionSchema`), and stays strict: a field the contract does not have is still refused.
- Tests seal an action that answers a message box, and check that a sealed action takes exactly the contract's fields.

Area: tooling only (the `workflow/` workspace). The Chummer app, `bin/`, the capture runner, the comparer and the contracts are untouched. Evidence: unit tests, and sealing the contexts of a recorded run that failed this way.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. `discrepancy-diagnosis` already requires the context to hold the expanded actions up to the capture; the code did not meet it for this action.

## Impact

- `workflow/src/diagnosis/context.ts` and `workflow/tests/context.test.ts`. The scenario job's context uses the same schema and takes the field too.
- A context without message box actions keeps its manifest and its hash. No dependency changes.

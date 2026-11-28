# Proposal

## Why

Discovery is meant to grow the suite where the captures never reach, and the loop is meant to keep going until nothing reachable is left. In practice the suite stopped at tab selection. The capture runner can click, edit values, pick items, open context menus and save and reopen a character, yet discovery may propose only `selectTab`, `waitFor`, `wait` and `capture`, because its plan vocabulary is a separate list that was never widened. Every binding other than a tab selection is counted as out of reach and never becomes a target. Fifty-nine dialogs are deferred in the scope file because "no case opens it", which stays true as long as discovery may not open them. `npm run loop` ends `converged` as soon as one discovery admits nothing, so a green suite with hundreds of untried bindings counts as finished. The latest coverage manifest lists 873 active bindings (449 `Click`, 116 `CheckedChanged`, 41 `ValueChanged`, 69 menu `Opening`); karma and nuyen spending in career mode and nearly every selection dialog have no scenario, and discovery has admitted two tab-selection scenarios in total.

## What Changes

- **One action vocabulary, kept in step with capture.** Discovery's plan actions are a hand-written list that a test checks against the case file schema: every schema action is a plan action or an exclusion with a reason (`include`: plans write their actions out). `include` stays in the answer schema, so a plan that uses it is an `invalid-plan`, not an invalid answer.
- **Acting actions validated as the runner performs them.** A control takes an action according to the UI Automation patterns the runner uses, by its declared type or the WinForms base type of a custom control (`SplitButton` is a button). A context menu is the control's designer menu or a menu the class's code assigns to tree nodes; item texts compare without accelerator ampersands. The validator follows the window a plan acts in: an opening action enters the dialog it opens, and a click on a button that closes the dialog (a `DialogResult` in the designer or the handler, or `Close()`) returns to the opener.
- **Message boxes.** A new capture action, `answerMessageBox`, presses a button of a standard message box by its role (`OK`, `Cancel`, `Yes`, `No`, `Abort`, `Retry`, `Ignore`). The inventory records which handlers can show one, so a plan that spends karma can answer the confirmation.
- **Radio buttons and check boxes.** `click` selects a radio button too, and the events `click` raises depend on the control type: `Click` and `CheckedChanged` on check boxes and radio buttons.
- **Proofs on the right controls.** A `contextMenu` action proves the menu's `Opening` and the invoked item's `Click`, never a binding of the control it opened the menu from.
- **Targets only for bindings a plan can prove.** A binding becomes a target only when its control is a window the trees can match and its type takes an action that raises its event, or it is an item of a context menu a plan can open. Everything else is out of reach, counted by event and control type.
- **Reachable dialogs and unsafe effects.** The inventory follows each handler's calls into every method of the app's sources it can resolve by name, as deep as they go, and records the forms they create and their effects. A deferred class that an active handler opens is `reachable`. A binding whose code opens a file or folder dialog, starts a process, prints or previews, opens a viewer window outside the inventory, makes a network request, closes the main form or the form under test, or opens a class that stays deferred is deferred as unsafe.
- **No shared fixture between sides.** Every case with an acting action gets one fixture copy per side, as `saveReload` cases already do.
- **Plan failures without hiding regressions.** The coverage contract gives each failed action a typed `kind`. A plan is `failed-plan` only when both sides fail the same action with the same kind; any other failure stays `execution-failed` with exit status 2, so a candidate-only failure is never hidden.
- **Attempts, untried first.** `parity/discovery/attempts.json`, written even when nothing is admitted, records per source hash each target that got a scenario job and the attempt's outcome. Selection takes feasible untried targets first.
- **Convergence is saturation.** `npm run loop` goes on after an empty discovery while feasible untried targets remain, and ends `converged` only when none remains or after `--saturation <n>` empty discoveries in a row (default 2). Coverage is recorded for every iteration.
- **Evals measure yield.** A scenario record is labelled with the coverage its plan newly proved. An eval sample gets a yield only from a capture of its own plan (`run --capture`) or, when its plan equals the recorded one, from the record; `certify --metric yield` refuses a run with unscored samples.

Area: the workflow's tooling (`workflow/`), the capture runner's actions, staging and coverage contract (`parity/`, `contracts/`), `parity/inventory/scope.json`, the discovery documents and docs. The Chummer app and `bin/` are untouched. Evidence: workflow tests for the vocabulary check, each action's validation, dialog and message box flows, proof keys, targets and out-of-reach counts, call-graph effects, attempts, saturation and yield; parity tests for `answerMessageBox`, radio buttons, per-side staging and failure kinds; a live discovery from a green thread that admits a career scenario that spends karma through its confirmation and one that opens a dialog, with coverage and the canonical hash before and after.

## Capabilities

### Modified Capabilities

- `interaction-discovery`: targets include provable bindings and reachable dialogs; plans use every case file action; plan failures, attempts and selection order.
- `interaction-inventory`: handlers' call graphs, opened forms, prompts and unsafe effects; reachable classes; context menu, check box and radio button proofs.
- `visual-parity-capture`: `answerMessageBox`, radio buttons, per-side staging for acting cases, typed failure kinds.
- `workflow-loop`: convergence needs saturation; coverage is recorded per iteration.
- `agent-evaluation`: scenario jobs are scored and certified on yield.

## Impact

- Edited: `workflow/src/discovery/`, `workflow/src/inventory/`, `workflow/src/loop-driver/`, `workflow/src/evals/`; `parity/src/Parity.Capture/` (the new action, radio buttons, staging, failure kinds) with its tests; `contracts/schemas/parity-cases.schema.json` and `parity-execution-coverage.schema.json` with regenerated code; `parity/inventory/scope.json`; `AGENTS.md` and `README.md`.
- New: `parity/discovery/attempts.json`.

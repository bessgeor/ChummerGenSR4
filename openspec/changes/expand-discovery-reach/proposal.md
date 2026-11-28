# Proposal

## Why

Discovery is meant to grow the suite where the captures never reach, and the loop is meant to keep going until nothing new can be reached. In practice the suite stopped at tab selection. The capture runner can click, edit values, pick items, open context menus and save and reopen a character, yet discovery may still propose only `selectTab`, `waitFor`, `wait` and `capture`, because its plan vocabulary is a separate list that was never widened. Every event binding other than a tab selection is counted as out of reach and never becomes a target. Fifty-nine dialogs are deferred in the scope file because "no case opens it", which stays true as long as discovery may not open them. `npm run loop` then ends `converged` as soon as discovery admits nothing, so a green suite with hundreds of untried bindings counts as finished. The latest coverage manifest lists 873 active bindings (449 `Click`, 41 `ValueChanged`, 69 menu `Opening`); karma and nuyen spending in career mode and nearly every selection dialog have no scenario, and discovery has admitted two tab-selection scenarios in total.

## What Changes

- **One action vocabulary.** Discovery's plan actions are the case file's actions (`setValue`, `click`, `selectItem`, `contextMenu` and `saveReload` besides the tab and wait actions), taken from the case file schema, not a list of its own. A test fails when the schema has an action that discovery neither offers nor excludes with a reason, so capture and discovery cannot drift apart again. The validator checks each acting action's control against the inventory of the form or dialog it acts in, and that the control's type takes the action; a context menu item must be an item of the control's menu.
- **Bindings become targets.** Every unexercised binding of an active or reachable class whose event an action raises becomes a target (`<Class>.<target>.<Event>`), grouped with the other bindings of the same handler. The action-to-event map (`actionEvents`) gains the context menu's `Opening` and its items' `Click`. Only events no action raises stay out of reach, so a new action shrinks that count by itself.
- **Reachable dialogs.** The inventory records, for each handler, the forms it creates (`new frmX(`) in its body or in methods of the same class it calls. A deferred class that an active class's handler opens is `reachable`: its controls and bindings become targets, entered through that handler. A deferral whose reason is only that no case opens the class is refused for a reachable class. A handler that opens a file dialog, starts a process, prints or quits is `unsafe`: its binding is deferred with that reason and no plan may act on it.
- **Untried targets first.** Every target a discovery ranked, planned or captured is recorded with its outcome in the registry under the source hash; the next discovery ranks untried targets before tried ones, so successive threads cover new ground instead of re-proposing the same tabs.
- **Convergence is saturation.** `npm run loop` goes on after a thread whose discovery admitted nothing while untried targets remain, and ends `converged` only when no target is untried or the last `--saturation <n>` discoveries (default 2) admitted nothing. Each thread's outcome and `loop.json` record coverage: observed of active controls, exercised of active bindings, reachable and deferred classes, out-of-reach bindings by event.
- **Evals measure yield.** A scenario job's record is labelled with the controls and bindings its captured plan newly proved. `npm run eval` scores `yield` for scenario runs, `certify --metric yield` certifies on it, and tuning can target it. Prompt versions `rank-v3` and `scenario-v2`.

Area: the workflow's tooling (`workflow/`), `parity/inventory/scope.json`, the discovery registry and docs. The Chummer app, the parity tools' capture actions and `bin/` are untouched. Evidence: workflow tests for each new action in plans and validation, the drift test, binding targets and out-of-reach counts, reachable and unsafe classes, untried-first ranking, the loop's saturation rule and the yield label; a live discovery from a green thread that admits at least one scenario with an acting action on a career form and one that opens a dialog, with coverage before and after and the canonical hash before and after.

## Capabilities

### Modified Capabilities

- `interaction-discovery`: targets include bindings and reachable dialogs; plans use every case file action; targets are tried in order of what is untried.
- `interaction-inventory`: handlers record the forms they open; reachable and unsafe classes and bindings.
- `workflow-loop`: convergence needs saturation; coverage is recorded per thread.
- `agent-evaluation`: scenario jobs are scored and certified on yield.

## Impact

- Edited: `workflow/src/discovery/` (job schemas, prompts, plan validator, targets, registry), `workflow/src/inventory/` (handler bodies, scope check, action events), `workflow/src/loop-driver/` (the decision and its records), `workflow/src/evals/` (yield), `parity/inventory/scope.json`, `AGENTS.md` and `README.md`.

# Design

## Context

Three lists decide how far the suite can grow, and today they disagree:

- the case file schema's actions (`contracts/schemas/parity-cases.schema.json`), which the capture runner executes: ten actions;
- discovery's `planActionTypes` (`workflow/src/discovery/job-schemas.ts`) and the registry's action schema: five of them, with a prompt that says the agent cannot click, edit, select or open dialogs;
- the inventory's `actionEvents` (`workflow/src/inventory/coverage-manifest.ts`), which already maps `setValue`, `click` and `selectItem` to the events they prove.

`computeTargets` turns only tab-selection bindings into targets and counts every other binding as out of reach. `parity/inventory/scope.json` defers each dialog by hand. The loop's decision (`workflow/src/loop-driver/`) goes on only when something was merged, admitted or activated.

## Goals / Non-Goals

**Goals:**

- What the capture runner can do, discovery can propose, and a test keeps it so.
- Each binding an action can raise is a target until a capture proves it or it is deferred for a reason other than "no case reaches it".
- The loop stops when discovery has nothing left to try, not when one attempt finds nothing.
- Discovery's prompts are judged by the coverage they add.

**Non-Goals:**

- No new capture actions: drag and drop, keyboard shortcuts and multi-window flows stay out of reach and are counted as such.
- No change to how coverage is proved: only recorded UI trees and performed actions prove it, as before.

## Decisions

### Vocabulary from the schema

`planActionTypes` is generated from the case file schema's action enum, minus `include` (plans write actions out), which is the one documented exclusion. `PlanActionSchema` gains `control`, `value` and `item` (nullable, as the other fields), and `fields` gains each new action's fields as the schema's description states them. `scenarioActions` maps every plan action to its case file action. A test reads the schema's enum and fails when an action is neither a plan action nor in the exclusions with a reason.

### Validating acting actions

The plan vocabulary gains, per form class and reachable dialog class, its controls with their types and context menus, and each menu's item texts (designer text or `Tab_`-style language string). An acting action is valid when its control is a control of the class the plan is acting in (the fixture's form, or the dialog its last opening action reached) and its type takes the action: `setValue` a text box, numeric up-down, combo box with text or check box; `click` a button, check box, radio button, link label or tool strip item; `selectItem` a combo box, list box, list view or tree view; `contextMenu` a control with a context menu and an item of that menu. `selectItem`'s item and `setValue`'s value are free text up to 200 characters: the runner already fails an action that changed nothing, and such a failure is the plan's execution failure (outcome `failed-plan`), recorded on its target, never the suite's. Plans act on fixture copies, so `saveReload` and edits never touch the tracked fixtures.

### Targets

`computeTargets` adds `kind: "binding"` targets: one per handler of an active or reachable class with at least one unexercised binding whose event is in the action-to-event map, listing those bindings and the controls they are on. `actionEvents` gains `contextMenu: ["Opening", "Click"]` (the strip's `Opening`, the item's `Click`). Out-of-reach counts are per event for bindings whose event no action raises.

### Reachable and unsafe classes

The inventory reads each handler's body and the bodies of methods of the same class it calls (one level deep, by name) and records `opens` (form classes created with `new`) and `effects` (`OpenFileDialog`, `SaveFileDialog`, `FolderBrowserDialog`, `Process.Start`, `PrintDocument`/`PrintPreviewDialog`, `Application.Exit`). A deferred class opened by a handler of an active class is `reachable`, with the opening bindings as its entries. `checkScope` refuses a reachable class whose reason is the generic "no case opens it" text; the scope file keeps deferrals with real reasons (modal file dialogs, printing, the About box if nothing opens it). A binding whose handler has an effect is `deferred` with the reason `unsafe: <effect>`, and the validator rejects a plan that acts on it.

### Untried first

The registry gains `attempts`: per source hash and target, the outcome of each try (`admitted`, `no-new-proof`, `invalid-plan`, `failed-plan`, `abstained`). The rank job sees each target's attempts; selection takes untried targets first by score, then tried ones by score and fewest attempts.

### Saturation

The loop's decision after a thread: go on when it merged a fix, admitted a scenario or activated a tuning (as before), or when its discovery left untried targets and fewer than `--saturation` consecutive discoveries admitted nothing. `converged` otherwise. A thread that did not discover (it found differences) counts toward neither. `loop.json` and `outcome.json` gain `coverage` with the manifest totals and the target counts by attempt state.

### Yield

A scenario record's label `yield` is the number of controls and bindings its plan's captures proved that no earlier registry entry for the source hash proved; an abstention and an invalid or failed plan yield 0. `yield` joins the scenario metrics, `certify --metric yield --min-pass <rate>` uses the share of items with a yield above 0, and the tuning targets accept it.

### Fixture tests and live runs

Fixture tests cover the schema-derived vocabulary and its drift test, each action's validation, binding targets and out-of-reach counts, handler bodies with `opens` and `effects`, reachable and unsafe classes in the manifest, attempts and selection order, the loop's saturation decision, and the yield label. Only a live discovery shows that the agents propose acting plans the app accepts and that the captures prove new bindings and dialogs.

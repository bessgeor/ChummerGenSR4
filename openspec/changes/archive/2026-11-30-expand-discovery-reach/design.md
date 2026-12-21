# Design

## Context

Three lists decide how far the suite can grow, and they disagree today:

- the case file schema's actions (`contracts/schemas/parity-cases.schema.json`), which the capture runner performs: ten actions;
- discovery's `planActionTypes` (`workflow/src/discovery/job-schemas.ts`) and the registry's action schema: five of them, with a prompt that says the agent cannot click, edit, select or open dialogs;
- the inventory's `actionEvents` (`workflow/src/inventory/coverage-manifest.ts`), which maps `setValue`, `click` and `selectItem` to the events they prove and proves nothing for `contextMenu`.

`computeTargets` turns only tab-selection bindings into targets. `parity/inventory/scope.json` defers each dialog by hand. The loop's decision (`workflow/src/loop-driver/`) goes on only when something was merged, admitted or activated. The runner (`parity/src/Parity.Capture/Ui/ControlActions.cs`) checks `setValue` and `selectItem` for a change but not `click` or `contextMenu`, records failures with a free-text reason, gives each side its own fixture copy only for `saveReload` cases, and has no way to answer a message box.

## Goals / Non-Goals

**Goals:**

- Whatever the runner performs, discovery can propose, and a test keeps the two in step.
- Every binding a plan can prove is a target until it is proved or deferred for a real reason; everything else is counted as out of reach with its cause.
- A failure that differs between the sides is never hidden as a plan problem.
- The loop stops when discovery has nothing feasible left to try.
- Discovery's prompts are judged by the coverage they add, measured on their own plans.

**Non-Goals:**

- No drag and drop, keyboard shortcuts or main menu drop-downs: they stay out of reach and are counted as such.
- No change to what proves coverage: recorded trees and performed actions only.

## Decisions

### Vocabulary

`planActionTypes` stays a hand-written list with, for each action, its fields, its validator rule and its mapping to the case file action; `planExclusions` names `include` with its reason. A test reads the schema's action enum and fails when an action is in neither list, or when a listed action has no field, rule or mapping. The answer schema's enum is `planActionTypes` plus the exclusions, so an `include` reaches the validator and becomes `invalid-plan`. `PlanActionSchema` gains nullable `control`, `value`, `item` and `button`.

### Which controls take which action

The table follows the runner's UI Automation access (`UiaControlAccess`, `ControlActions`), resolved by declared type or, for a type the source declares, its WinForms base type:

| Action | Types |
|---|---|
| `setValue` | `TextBox`, `MaskedTextBox`, `RichTextBox`, `NumericUpDown`, `ComboBox` with `DropDownStyle` other than `DropDownList` |
| `click` | `Button` (and subclasses such as `SplitButton`), `CheckBox`, `RadioButton` |
| `selectItem` | `ComboBox`, `ListBox`, `ListView`, `TreeView` |
| `contextMenu` | a control with a designer context menu, or a `TreeView` of a class whose code assigns context menus to nodes |

A hosted parity test runs each pair on a test form, so the table and the runner cannot disagree unnoticed.

### Context menus

The inventory reads designer lines `this.X.ContextMenuStrip = this.Y` and code-file assignments `<expr>.ContextMenuStrip = <strip>`; a code assignment in a class with one `TreeView` belongs to it, otherwise to every `TreeView` of the class. A `contextMenu` item is valid when, without `&`, it is the text of an item of one of the control's menus; if more than one item of those menus has that text, the plan is valid but proves nothing, since the performed action does not record which menu opened.

### The window a plan acts in

The validator keeps a stack, starting with the fixture's form. An acting action whose binding's code opens a form class pushes it; `answerMessageBox` is valid only when the last acting action's code can show a message box (`MessageBox.Show` in its call graph), and leaves the stack as it is; a `click` on a button whose designer sets `DialogResult`, or whose handler sets `DialogResult` or calls `Close()`, pops. `selectTab`, `waitFor` and acting actions are checked against the top of the stack.

### Proof keys

`actionEvents` becomes type-dependent: `click` raises `Click` and, on check boxes and radio buttons, `CheckedChanged`; `setValue` raises `TextChanged` and `ValueChanged`; `selectItem` raises `SelectedIndexChanged`, `SelectedValueChanged` and `AfterSelect`. A `contextMenu` whose text exactly one item of the control's menus has proves `<Class>.<item>.Click` for that item and `<Class>.<strip>.Opening` for its strip; otherwise it proves nothing, and it never proves a binding of the control. `answerMessageBox` and `saveReload` prove no binding.

### Targets and out of reach

A binding is a target when either its control is a window (not windowless) and its type takes an action that raises its event, or its control is an item of a context menu of a control that takes `contextMenu` and no other item of that control's menus has its text, or it is the `Opening` of a menu with such an item. Targets are grouped per handler (`<Class>#<handler>`). A binding whose code can show several message boxes stays in its handler's target until each prompt that counts (one with a text that is not ambiguous) was proved from a capture's message box. Only the box in the capture right after the action on the binding's own control counts for it: one that opens after a dialog is accepted or an earlier box is answered cannot be proved, so its handler stays a target. Everything else that is unexercised is out of reach, counted by event and by control type, so the counts say what a new action would unlock.

### Call graph, opened forms and effects

The inventory parses each code file's methods (name, class, body span) and, for each binding, follows calls from its handler to methods of the app's sources (`Chummer/`, `Core/`) resolved by name, with a visited set and no depth limit: a call without a receiver or on `this` or `base` first in the same class and else in every class that defines that name, a call on another receiver in every class that defines it, `new <Class>(` to its constructors, and raising an app event (`Event(` or `Event?.Invoke(`) to the methods subscribed to it with `+=`. `InitializeComponent` is not followed: it creates a form's components, such as a file dialog the form may never show. Over the reached bodies it records `opens` (`new <Form>(` for inventoried classes), `prompts` (the texts of the `MessageBox.Show` calls: a parameter followed back to the reached calls' arguments, a name to what the method assigns, with what it adds by `+=` standing as any text after it), and `effects`: `OpenFileDialog`, `SaveFileDialog`, `FolderBrowserDialog`, `Process.Start`, `PrintDocument`, `PrintPreviewDialog`, `frmViewer`, `HttpWebRequest`, `WebClient`, `HttpClient`, `Application.Exit`, and `Close()` or `Dispose()` called on its own instance by the main form (the class that sets `IsMdiContainer`) or by a form the code gives an `MdiParent`, or on the main form's MDI children; a dialog closing itself is the window stack's return, not an effect. Resolving by name over-approximates: an extra effect defers a binding that would be safe, and an extra opened form can also make a class reachable, with an entry that never shows it. A binding with an effect, or one that opens a class that stays deferred, is deferred with `unsafe: <effect>` or `unsafe: opens <class>`.

Prompts would suffer more from that over-approximation: a `Load` on an XML document reaches every `Load` of the app and its error boxes, which no plan can show, so a handler could never be covered. A prompt reached only through calls by a name that several classes define is therefore marked ambiguous (a method of the calling class, a constructor and an event's subscribers are not guesses). It stays recorded and counts for nothing toward coverage.

### Reachable classes

A deferred class that a target binding of an active or reachable class opens is `reachable`, with those bindings as its entries; its controls and bindings count as active. `checkScope` refuses a reachable class whose reason is the generic "no case opens it". The scope file keeps real deferrals (the About box when nothing active opens it, the updater, printing, exports to files).

### Staging and failure kinds

`ParityCase.Saves` becomes `ParityCase.Acts`: true for a case with any `setValue`, `click`, `selectItem`, `contextMenu`, `answerMessageBox` or `saveReload`, which then gets one fixture copy per side. Each failed action in `coverage.json` gets `kind`: `no-change`, `not-found`, `wrong-type`, `no-menu`, `no-item`, `no-message-box`, `timeout`, `window-gone` or `other`. A plan is `failed-plan` only when both sides recorded a failure at the same action index with the same kind; then it is recorded on its target and its case does not count as an execution failure of the discovery's run. Any other failure is `execution-failed` and keeps exit status 2.

### Attempts and selection

`parity/discovery/attempts.json` (schema in `workflow/src/discovery/attempts-document.ts`) holds per source hash and target the attempts: outcome (`admitted`, `no-new-proof`, `invalid-plan`, `failed-plan`, `execution-failed`, `abstained`, `job-failed` for a job that failed with `invalid_output` or `refused`), thread and time. It is written after every register step, also when nothing was admitted, under a lock in `out/` held over its read and its write, and is not rendered into a case file. A target is *tried* once it got a scenario job; a job that did not start for the budget is no attempt. The rank job sees each target's attempts. Selection takes targets not ranked `infeasible`: untried ones first by score, then tried ones by score and fewest attempts. A target is *feasible untried* when the latest rank did not call it `infeasible` and it has no attempt.

### Saturation

After a thread, the loop goes on when it merged a fix, admitted a scenario or activated a tuning, or when its discovery left feasible untried targets and fewer than `--saturation` discoveries in a row admitted nothing. A thread that did not discover counts toward neither. A discovery that had targets and ranked none leaves none known to be feasible, and the decision says so. `converged` otherwise. `outcome.json` and each iteration of `loop.json` record `coverage`: the manifest totals, out-of-reach counts by event and type, reachable and deferred classes, and targets that are feasible untried, tried, infeasible and covered. A target is covered when the registry has proved all of it for the source hash, whichever scenario did, and is then in no other list.

### Yield

A scenario record's `yield` is the number of controls, bindings and prompts its captures proved that no registry entry for the source hash proved before; a plan that was not captured and a `failed-plan` yield 0, and an `execution-failed` capture has none. An eval sample whose plan's actions hash equals the recorded plan's takes the record's yield; any other sample has no yield unless `npm run eval -- run --capture` runs its plan on the desktop lane like a discovery plan. Yields counted together must be measured alike: the label records the baseline documents, the capture inputs, the timings and the threshold, a dataset item takes them over, and `run --capture` uses the item's timings and threshold and refuses other capture inputs, before any job and again before each capture. An `execution-failed` capture of an eval run is an execution failure: the sample records it, the run exits with 2 and no tuning step decides past it. `certify --metric yield` uses the share of test items with a yield above 0 and refuses a run with a sample that has no yield; tuning on `yield` needs `--capture`.

### Fixture tests and live runs

Fixture tests cover the vocabulary check, each table row, menus from designer and code, the window stack with dialogs and message boxes, proof keys, targets and out-of-reach counts, the call graph with effects several calls deep and across classes, reachable and unsafe classes, attempts, selection, saturation and yield. Hosted parity tests cover each action and type pair, `answerMessageBox`, radio buttons, per-side staging and failure kinds. Only a live discovery shows that the agents propose acting plans the app accepts and that the captures prove new bindings and dialogs.

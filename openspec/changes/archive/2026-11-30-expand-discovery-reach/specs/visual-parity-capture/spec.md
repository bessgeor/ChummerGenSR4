## MODIFIED Requirements

### Requirement: Runs are staged in a run-scoped folder with the canonical settings
Each run SHALL create `out/runs/<runId>/` and stage both executables there, each with copies of the canonical `data`, `lang`, `settings`, `sheets` and `export` folders from `bin/`, and with copies of the fixtures. Both executables SHALL load the staged fixture copies. A case whose actions hold `setValue`, `click`, `selectItem`, `contextMenu`, `answerMessageBox` or `saveReload` SHALL get one copy of its fixture per side, so that neither side opens a file the other changed; every other case SHALL have one copy for both sides. Nothing the run writes SHALL land outside `out/runs/<runId>/`, except the app's own registry key.

#### Scenario: Committed files are untouched
- **WHEN** a run completes
- **THEN** `git status` shows no change to tracked files

#### Scenario: Saving case
- **WHEN** a case with `saveReload` runs on both sides
- **THEN** the candidate side opens a copy of the repository fixture, not the file the canonical side saved

#### Scenario: A clicking case
- **WHEN** a case whose only acting action is a `click` runs on both sides
- **THEN** each side opens its own copy of the repository fixture

### Requirement: Actions edit values, press buttons and select items
A case action of type `setValue` SHALL name a `control` and a `value`, `click` a `control`, and `selectItem` a `control` and an `item`; the loader SHALL fail when an action lacks a field its type requires or has one it does not take. The control SHALL be the first element of the active window whose UI Automation ID is the control name and that is on screen and enabled; none SHALL fail the action naming the control and the window. `setValue` SHALL set the control's text, or, for a control that is not an edit box such as a numeric up-down, the text of its first child window that is one, then move focus out of the control with Tab, and SHALL fail when the control held the value before or does not hold exactly the value afterwards. `click` SHALL invoke a button, toggle a check box or select a radio button, and SHALL fail for a control that supports none of these. `selectItem` SHALL select the item whose name is `item` among the control's descendants, and SHALL fail when there is no such item, when it was already selected or when it is not selected afterwards. None of these actions SHALL move the pointer.

#### Scenario: Value typed into a text box
- **WHEN** a case performs `setValue` with control `txtCharacterName` and value `Diego Parity`
- **THEN** the text box holds `Diego Parity` and the action is `performed`

#### Scenario: Value already present
- **WHEN** `setValue` names a value the control already holds
- **THEN** the action is `failed` with a reason saying the value did not change
- **AND** the rest of the side is `not-run`

#### Scenario: Clamped number
- **WHEN** `setValue` gives a numeric up-down a value above its maximum
- **THEN** the action is `failed` with the value the control holds

#### Scenario: Unknown control
- **WHEN** `click` names a control that the active window does not show
- **THEN** the action is `failed` naming the control and the window

#### Scenario: Field of another action type
- **WHEN** a `click` action has an `item`
- **THEN** loading fails naming the action

#### Scenario: A radio button
- **WHEN** `click` names a radio button that is not selected
- **THEN** it is selected afterwards and the action is `performed`

### Requirement: Execution coverage is audited and written for every run
At the end of a run that reaches its last case, the capture runner SHALL write `coverage.json`, conforming to `parity-execution-coverage.schema.json`, with an audit of every case and side. For each side it SHALL record whether the action indexes are exactly `0 … n-1` for the case's `n` planned actions with each record naming its planned action, every failed action with its reason and its kind (`no-change`, `not-found`, `wrong-type`, `no-menu`, `no-item`, `no-message-box`, `timeout`, `window-gone` or `other`) and any startup failure, the optional tabs found absent and the actions skipped with them as separate lists, the filtered and not-run counts, and for each planned capture its outcome and whether the side wrote a file for it. Coverage SHALL be invalid when indexes are not contiguous, when an action failed or a side failed at startup, when a performed capture left no file, or when a file exists for a capture whose action did not perform. Invalid coverage SHALL give the run the execution-failure status (2). Optional absences and their skipped actions SHALL NOT make coverage invalid.

#### Scenario: Complete run
- **WHEN** every action of both sides performs, except an optional tab that is absent and the actions skipped with it
- **THEN** `coverage.json` is valid
- **AND** the absent tab is listed under `optionalAbsent` and its skipped actions under `skippedOptional`

#### Scenario: Gap in the action records
- **WHEN** a side's records skip an index or repeat one
- **THEN** coverage is invalid with the reason `action-gap:<case>/<side>`
- **AND** the run exits with status 2 even if every visual row passed

#### Scenario: Performed capture without a file
- **WHEN** a capture action is recorded as performed but the side wrote no file for it
- **THEN** coverage is invalid with the reason `capture-without-file:<case>/<side>`

#### Scenario: Kind of a failure
- **WHEN** `setValue` fails because the control already held the value
- **THEN** the failed action's kind is `no-change`

## ADDED Requirements

### Requirement: Message boxes are answered by their buttons
A case action of type `answerMessageBox` SHALL name a `button`, one of `OK`, `Cancel`, `Yes`, `No`, `Abort`, `Retry` and `Ignore`. It SHALL act on the active window when that is a standard message box of the app, and press the button with that role. It SHALL fail with the kind `no-message-box` when the active window is not a message box, and with `not-found` when the message box has no such button; it SHALL then leave the message box open. It SHALL wait, as the other acting actions do, until the call returns or the active window changes. It SHALL NOT move the pointer.

#### Scenario: Confirming a karma expense
- **WHEN** a career case clicks `cmdImproveBOD`, the app asks for confirmation, and the case performs `answerMessageBox` with `Yes`
- **THEN** the message box closes, the karma is spent, and the action is `performed`

#### Scenario: No message box
- **WHEN** `answerMessageBox` runs while the character form is the active window
- **THEN** the action is `failed` with the kind `no-message-box`

## MODIFIED Requirements

### Requirement: Captures do not depend on earlier input, the time or an unfinished paint
Before each capture, after the last activation of the captured window, the capture runner SHALL hide the focus rectangles and underlined access keys of that window and of every window inside it. While it takes the capture, every visible date and time picker of the window whose time lies between the first start of the app in this case and now, give or take a minute, SHALL show 23 November 2010, 15:45; the app's own value SHALL NOT change, no event SHALL reach the app, and the picker SHALL show its own time again afterwards, also when the capture fails. A picker with another time or none, or that does not allow the fixed time, SHALL be left as it is. In the same way, every text of the rows in view of a list that is a date and time in that range SHALL show the fixed time during the capture and its own again afterwards, and every other text SHALL be left as it is. The runner SHALL then have what the app marked to be painted painted, and SHALL take pictures of the window 50 ms apart until two in a row are the same, for at most 3 seconds; only then SHALL it wait for the text cursor and take the capture. When the window is not the foreground window before or after the capture, the runner SHALL activate it and repeat all this, and SHALL fail the action after three such attempts; when the pointer was moved, it SHALL fail the action. The cache key's format version SHALL change whenever any of this changes.

#### Scenario: Message box after a key press
- **WHEN** a message box opens after a key press on one side and after a click on the other
- **THEN** neither capture shows a focus rectangle or underlined access keys

#### Scenario: Dialog that starts at the current time
- **WHEN** a dialog whose date starts at the current time is captured on both sides hours apart
- **THEN** both captures show the same date and time

#### Scenario: Karma entry of this run
- **WHEN** a case adds a karma entry and the list with it is captured on both sides at different times
- **THEN** both captures show the same date and time in the new row, and the older rows show their own

#### Scenario: Wrong date
- **WHEN** a picker shows a date from before the app started
- **THEN** the capture shows that date

#### Scenario: Window that is still painting
- **WHEN** a picture is taken while the window paints
- **THEN** it is not used, and the capture shows the painted window

#### Scenario: Another program takes the foreground during the capture
- **WHEN** another window takes the foreground after the checks and before the picture is taken
- **THEN** the picture is not used

### Requirement: Actions edit values, press buttons and select items
A case action of type `setValue` SHALL name a `control` and a `value`, `click` a `control`, and `selectItem` a `control` and an `item`; the loader SHALL fail when an action lacks a field its type requires or has one it does not take. The control SHALL be the first element of the active window whose UI Automation ID is the control name and that is on screen and enabled; none SHALL fail the action naming the control and the window. `setValue` SHALL set the control's text (that of an edit box of several lines by replacing all of it as typing would, so that the app is told), or, for a control that is not an edit box such as a numeric up-down, the text of its first child window that is one, then move focus out of the control with Tab, and SHALL fail when the control held the value before or does not hold exactly the value afterwards. `click` SHALL invoke a button, toggle a check box or select a radio button, and SHALL fail for a control that supports none of these. `selectItem` SHALL select the item whose name is `item` among the control's descendants, and SHALL fail when there is no such item, when it was already selected or when it is not selected afterwards. None of these actions SHALL move the pointer.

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

#### Scenario: Text box of several lines
- **WHEN** a case performs `setValue` on a text box of several lines that can be edited
- **THEN** the box holds the value and the app gets its text change event

### Requirement: Every action gets exactly one execution outcome
For each case and each side, the runner SHALL record exactly one outcome for every expanded action, indexed contiguously from zero: `performed`, `failed`, `optional-absent`, `skipped-optional`, `filtered` or `not-run`. A `filtered` capture SHALL still move the focus as the capture would, so that a dialog the app shows then can be answered. A failed action SHALL stop that side of the case, and the remaining actions of that side SHALL be recorded as `not-run`. An absent optional tab SHALL NOT be recorded as a failure, and a failed required action SHALL NOT be recorded as a skip. At the start of a side and before each action, each attempt to bring the app's window to the foreground SHALL apply to the window the app shows then; an app that has exited, or that shows no window for 10 s after it had shown one, SHALL fail the side. An action that has not ended after 5 min, plus the time of a `wait`, SHALL be `failed` with a timeout reason, and the runner SHALL end the app then, so that a call into it that never returns does not stop the run.

#### Scenario: Optional tab absent
- **WHEN** an optional `selectTab` finds no tab with that name
- **THEN** that action is `optional-absent`
- **AND** the following `waitFor` and `capture` actions up to the next `selectTab` are `skipped-optional`
- **AND** the execution status of that side is not failed

#### Scenario: Required action fails
- **WHEN** a required `waitFor` times out
- **THEN** that action is `failed`, with the error message
- **AND** every later action on that side is `not-run`
- **AND** the run exits with the execution-failure status even if every visual result passed

#### Scenario: Character fails to open
- **WHEN** the app shows a window without the character form's status bar, such as an unhandled-exception dialog, instead of the character
- **THEN** that side fails at startup with a reason naming the window's title
- **AND** every action on that side is `not-run`

#### Scenario: The app replaces its window while it is activated
- **WHEN** the app's window is gone at one attempt to bring it to the foreground and the running app shows another one
- **THEN** the next attempt applies to the new window, maximized if this is the start of the side

#### Scenario: Window activation fails
- **WHEN** the app's window cannot be brought to the foreground after the bounded retries
- **THEN** the action is `failed` with a reason that starts with `window-activation`

#### Scenario: Call that never returns
- **WHEN** an action sends the app a message whose handler shows a dialog that nothing answers
- **THEN** the app is ended after the limit, the action is `failed` with a timeout reason, and the run goes on with the other side

### Requirement: Actions apply to the active window and do not block on dialogs
Every action SHALL apply to the active window: the main window when it is enabled, otherwise the topmost visible window it owns, followed while that window is disabled too; a disabled window that shows no owned window for 10 s SHALL fail the action. Activation, `selectTab`, `waitFor`, the new actions, the capture and the UI tree SHALL use it. A `setValue`, `click`, `selectItem` or `contextMenu` call, and moving the focus to the status bar before a capture, SHALL run so that a dialog it opens does not block the runner: the action SHALL wait until the call returns or the active window changes, for at most 10 s, otherwise fail, and then until the app's UI thread has handled a sent message, and the settle time. A call still running when its action ends SHALL be kept until the window it started from is active again; at the end of each acting action and before every action, such a call SHALL have returned within 10 s, and its failure, or its not returning, SHALL fail that action. It SHALL NOT be dropped. `setValue` SHALL press Tab only when its call returned, and SHALL wait until the edit box has lost the keyboard focus.

#### Scenario: Button opens a dialog
- **WHEN** `click` presses `cmdAddGear`, whose handler shows the gear selection dialog
- **THEN** the action is `performed` while the dialog is open
- **AND** the next `selectItem` acts on the dialog's controls

#### Scenario: Capture with a dialog open
- **WHEN** a capture runs while the gear selection dialog is open
- **THEN** the capture holds the dialog's visible window
- **AND** with UI trees, the candidate's tree is the dialog's

#### Scenario: Nothing happens
- **WHEN** a call neither returns nor opens a window within 10 s
- **THEN** the action is `failed` with a timeout reason

#### Scenario: Losing the focus opens a dialog
- **WHEN** a capture moves the focus to the status bar and the control that loses it asks the user something
- **THEN** the capture holds that dialog, and a later `answerMessageBox` can answer it

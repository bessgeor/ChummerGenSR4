# visual-parity-capture Specification

## Purpose
Defines how the capture runner drives the canonical and candidate executables through the same UI scenarios on real characters, captures what they show, and reports execution outcomes apart from visual pass/fail.

## Requirements

### Requirement: Cases are declared in a validated case file
The capture runner SHALL read its cases from a case file that conforms to `parity-cases.schema.json`. Each character entry SHALL name a fixture path relative to the case file and an explicit mode, `build` or `career`. An entry MAY carry its own `actions`, which replace the mode's actions for that entry, together with a `scenario` name matching `^[a-z0-9][a-z0-9-]*$`; its case is then named `<mode>-<file>@<scenario>` instead of `<mode>-<file>`. The loader SHALL fail when a fixture is missing, when the declared mode does not match the character's `<created>` flag, when an included sequence is unknown or included recursively, when an entry has `actions` without `scenario`, `scenario` without `actions` or an empty `actions` list, or when two cases have the same name.

#### Scenario: Mode mismatch
- **WHEN** a character entry declares `build` for a file whose `<created>` element is `True`
- **THEN** loading fails with an error naming the entry and both modes
- **AND** no executable is launched

#### Scenario: Sequences are expanded
- **WHEN** a case's actions include a named sequence
- **THEN** the case runs the sequence's actions in place of the include, in order

#### Scenario: An entry with its own actions
- **WHEN** an entry for `rigger.chum` in build mode has `scenario` `pets` and its own actions
- **THEN** the case `build-rigger@pets` runs those actions and not the case file's `buildActions`

#### Scenario: Actions without a scenario name
- **WHEN** an entry has `actions` and no `scenario`
- **THEN** loading fails naming the entry

### Requirement: The canonical executable is verified and never modified
Before any case runs, the runner SHALL compute the SHA-256 of the executable given with `--canonical-exe` and compare it with the pinned hash given with `--canonical-sha256`. It SHALL launch only a run-scoped copy whose hash also matches. It SHALL compute both hashes again after the last case. It SHALL NOT write to that executable's folder. Every hash SHALL be recorded in the run summary.

#### Scenario: Hash mismatch before the run
- **WHEN** the canonical executable does not have the pinned hash
- **THEN** the runner exits with the setup error status before launching anything

#### Scenario: Hashes recorded
- **WHEN** a run completes
- **THEN** the summary holds the canonical hash before and after the run for the source file and for the staged copy
- **AND** all four equal the pinned hash

### Requirement: Runs are staged in a run-scoped folder with the canonical settings
Each run SHALL create `out/runs/<runId>/` and stage both executables there, each with copies of the files and folders named with `--support-files` from the canonical executable's folder, and with copies of the fixtures. Both staged `settings` folders SHALL also get the settings files of `parity/fixtures/settings/`, before any overlay; one with the name of a canonical settings file SHALL be a setup error. Both executables SHALL load the staged fixture copies. A case whose actions hold `setValue`, `click`, `selectItem`, `contextMenu`, `answerMessageBox` or `saveReload` SHALL get one copy of its fixture per side, so that neither side opens a file the other changed; every other case SHALL have one copy for both sides. Nothing the run writes SHALL land outside `out/runs/<runId>/`, except the app's own registry key. A named file or folder that is missing SHALL be a setup error.

#### Scenario: Committed files are untouched
- **WHEN** a run completes
- **THEN** `git status` shows no change to tracked files

#### Scenario: Saving case
- **WHEN** a case with `saveReload` runs on both sides
- **THEN** the candidate side opens a copy of the repository fixture, not the file the canonical side saved

#### Scenario: A clicking case
- **WHEN** a case whose only acting action is a `click` runs on both sides
- **THEN** each side opens its own copy of the repository fixture

#### Scenario: A fixture with its own settings
- **WHEN** a case's character names `optional-rules.xml`, which is in `parity/fixtures/settings/`
- **THEN** both executables open the character with that settings file

### Requirement: A per-run settings overlay is declared and recorded
The runner SHALL accept an optional settings overlay folder. It SHALL copy the overlay's files over both staged apps at the same relative paths, after the canonical copies. It SHALL record the overlay path and each overlaid file's relative path and SHA-256 in the summary. An overlay SHALL NOT be applied to `bin/` or to any tracked file. An overlay file whose path would leave the staged app folder SHALL fail the run.

#### Scenario: Run without overlay
- **WHEN** no overlay is given
- **THEN** both executables run with the canonical settings
- **AND** the summary records that no overlay was applied

#### Scenario: Run with overlay
- **WHEN** an overlay folder holding `settings/default.xml` is given
- **THEN** both staged apps use the overlay's `settings/default.xml`
- **AND** `bin/settings/default.xml` is unchanged
- **AND** the summary lists `settings/default.xml` with its SHA-256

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

### Requirement: Captures do not depend on focus or activation history
Before each capture, the runner SHALL bring the active window to the foreground and paint its frame as active and, when the active window is the main window, move keyboard focus to the character form's status bar, so that neither earlier input nor the order in which windows were activated changes the captured pixels. A dialog SHALL keep the focus the case's actions left in it.

#### Scenario: Frame state is the same on both sides
- **WHEN** one side's window is the first one launched in the run and the other side's is not
- **THEN** both sides' captures show an active window frame and the same focused control

### Requirement: A capture holds exactly the visible window
Each capture SHALL contain the window's visible area and nothing else: no invisible resize borders and nothing outside the screens. It SHALL have the size at which the app renders itself, so a DPI-unaware app is captured at its logical size.

#### Scenario: Maximized window
- **WHEN** a maximized window's rectangle reaches past the screen edges
- **THEN** the capture starts at the window's visible top-left corner
- **AND** it includes the visible right and bottom edges of the window

### Requirement: Visual results are reported apart from execution outcomes
For every capture name produced by either side of a case, the runner SHALL write a result row. The row carries the pixel difference ratio, exact enough that one differing pixel of any window is above zero, the threshold, the capture paths and a pass flag. Unless `--threshold` allows more, a row SHALL pass only when no pixel differs, whatever the size of the window. A capture that only one side produced, while the other side's action did not fail, SHALL be a failing row with reason `missing-canonical` or `missing-candidate`. Captures missing because of an execution failure SHALL produce no visual row. The exit status SHALL distinguish all-pass (0), visual differences only (1), execution failures (2) and setup errors (3).

#### Scenario: Visual difference without execution failure
- **WHEN** every action performs and one capture differs beyond the threshold
- **THEN** that row fails with reason `visual-difference`
- **AND** the summary reports zero execution failures
- **AND** the runner exits with status 1

#### Scenario: Summary and results are written
- **WHEN** a run finishes with status 0, 1 or 2
- **THEN** `summary.json` conforms to `parity-capture-summary.schema.json`
- **AND** `results.json` conforms to `parity-capture-results.schema.json`

#### Scenario: One changed character in a large window
- **WHEN** both sides capture a window of 3840 x 2160 pixels and one character in it differs
- **THEN** the row fails with reason `visual-difference` and a difference above zero

### Requirement: Capture runs from the root entry points
The repository SHALL provide `npm start`, which runs the parity workflow: it builds the candidate from the current source into `out/`, runs capture one case at a time and compares each captured case, and `npm run parity`, which runs capture alone. Arguments after `--` SHALL be passed to the workflow, which passes the capture options `--case`, `--capture`, `--settings-overlay`, `--threshold` and `--case-file` to the capture runner and the comparer's options `--no-ocr` and `--tessdata <dir>` to the comparer. The candidate build SHALL NOT write to `bin/`. The capture runner SHALL accept `--run-folder-file <path>` and, once it has created its run folder, write that folder's full path to the file, so that the workflow compares exactly the run that capture wrote.

#### Scenario: Default start
- **WHEN** a contributor runs `npm start` on an interactive Windows desktop
- **THEN** the candidate is built under `out/`
- **AND** every case in the case file is run on both executables with the canonical settings
- **AND** every action of every side has an execution outcome in its case's summary
- **AND** the comparer writes its report into each case's run folder
- **AND** the canonical executable's hash is unchanged

#### Scenario: Options pass through
- **WHEN** a contributor runs `npm start -- --settings-overlay <dir>`
- **THEN** the capture runner applies that overlay to both staged apps

#### Scenario: Run folder reported to the caller
- **WHEN** the capture runner is given `--run-folder-file <path>` and creates its run folder
- **THEN** that file holds the run folder's full path
- **AND** the folder holds the run's summary when the run ends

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

### Requirement: Canonical sides can be reused from a capture cache
When the capture runner is given `--canonical-cache <dir>`, it SHALL compute for each case a key over the staged canonical executable's hash, a fingerprint of the staged canonical app folder after the overlay, the fixture's hash, the case name and mode, the expanded actions in order, the capture filter, the timing settings, the screens with each monitor's scale, the system DPI, the OS version and patch level, the cultures, the Windows colour, theme, system colour, font smoothing, window metric, text scale and high contrast settings windows are drawn with, the app's options in the registry key given with `--app-registry-key` (without the values whose names start as `--app-registry-ignored` says) and the hashes of the capture runner's own assemblies. If an entry with that key exists, it SHALL copy the entry's captures into the run, check each copy against the recorded SHA-256, and use the recorded action outcomes instead of launching the canonical executable. Otherwise it SHALL run the canonical side live and, if the side completed, store it under the key without overwriting an existing entry; it SHALL store only after the run's final check that the canonical executable is unchanged and after it has written the results, the coverage and the timing, so a run that ends as a setup error before then stores nothing. A missing or corrupted entry file SHALL be a setup error naming the entry. The candidate side SHALL always run live. The summary SHALL record each side's source (`live` or `cache`), the entry key and the run that stored it, and the cache folder with its hits, misses and stores. The cache folder SHALL be outside the repository or under `out/`. Without the option nothing SHALL be read from or written to a cache.

#### Scenario: Second run with unchanged inputs
- **WHEN** a run with `--canonical-cache <dir>` completes and the same command runs again with nothing changed
- **THEN** the second run does not launch the canonical executable
- **AND** each canonical side in its summary has source `cache` and names the first run
- **AND** its coverage audits the cached sides like live ones

#### Scenario: An input changes
- **WHEN** the case's actions, the fixture, the overlay or the screens differ from the stored run
- **THEN** the key differs and the canonical side runs live

#### Scenario: Corrupted entry
- **WHEN** a cached capture's file no longer has its recorded SHA-256
- **THEN** the run ends with the setup error status naming the entry

#### Scenario: Failed side
- **WHEN** a live canonical side fails
- **THEN** nothing is stored for that case

### Requirement: The pointer position does not decide captures
Once the app's main window is maximized and its bounds are stable, the capture runner SHALL move the mouse pointer to the middle of the window's title bar, before the startup delay. Before each capture it SHALL check that the pointer is still there; if it is not, or if it cannot be moved or read, the capture action SHALL fail with a reason that starts with `pointer:`. A side that such a failure stopped, or a `window-activation:` failure while the app's window existed and responded and the foreground window was none or one of another process other than the Windows crash dialog, or a failure because another process' dialog disabled the app's window, SHALL run again, up to three times, after the pointer has rested for 10 s or 2 minutes have passed: its captures and UI trees SHALL be deleted, the character copy restored from the fixture and the app started anew. The side's outcomes SHALL be those of its last run, and the summary SHALL list the failures of the interrupted runs in the side's `interruptions`. No other failure SHALL be repeated. The cache key's format version SHALL change whenever this placement changes.

#### Scenario: Pointer left over a control
- **WHEN** the pointer rests over a button or a text box of the app's window before a side starts
- **THEN** the side's captures show no hover effect of that position

#### Scenario: Pointer moved during a side
- **WHEN** the pointer leaves its spot on the title bar before a capture
- **THEN** that capture action fails with a `pointer:` reason naming both positions
- **AND** the side runs again from the original character once the pointer rests, with that failure in its `interruptions`

#### Scenario: Pointer moved in every run
- **WHEN** the pointer stops the side and all three repeats
- **THEN** the side is failed with the last run's `pointer:` reason and three `interruptions`

#### Scenario: Another program in the foreground
- **WHEN** a window of another program keeps the foreground while the runner activates the app's window
- **THEN** the side runs again, and its `interruptions` name that window

#### Scenario: A window of the app in the foreground
- **WHEN** another window of the app itself keeps the foreground
- **THEN** the side is failed with the `window-activation:` reason and does not run again

#### Scenario: The app crashed
- **WHEN** the app's window is gone or does not respond when its activation fails
- **THEN** the side is failed with a reason that says so and does not run again, whatever window is in the foreground

#### Scenario: Another program's dialog on the app's window
- **WHEN** another program shows a dialog that the app's window owns and that disables it, such as the Windows sign-in prompt
- **THEN** the runner neither captures that dialog nor sends it input, the action fails with a `window-activation:` reason that names it, and the side runs again

### Requirement: UI timing is recorded by a decorator around the driver
The capture runner SHALL measure every launch, activation, tab selection, label wait, wait, value edit, click, item selection, context menu, save and reload, capture and close through a decorator around its UI driver and sessions, recording the case, side, operation, target, duration and whether the call threw, and SHALL pass every exception through unchanged. At the end of a run that reaches its last case it SHALL write `timing.json`, conforming to `parity-capture-timing.schema.json`, with each live side's samples in order and their total, and per operation the count, failures, total, median, 80th percentile and maximum. A side served from the cache SHALL have no samples.

#### Scenario: Timing does not change outcomes
- **WHEN** a tab selection throws because the tab is absent
- **THEN** the sample is recorded as failed
- **AND** the action's outcome is the same as without the decorator

### Requirement: The character suite covers the main archetypes
The case file SHALL include, each with its declared mode, a build and a career face mage, a build and a career rigger, a hacker, a build and a career technomancer, an adept, a free spirit, and a pre-career build and a career Skull Carver, besides the existing build and career characters. Each fixture SHALL be reviewed for names, notes, links and images before it is added, and no fixture SHALL link another character file. `AGENTS.md` SHALL name the sourcebooks the suite needs and describe the overlay that enables them.

#### Scenario: Suite with its overlay
- **WHEN** a contributor runs `npm start -- --settings-overlay <dir>` with the documented sourcebooks enabled
- **THEN** every case opens on both executables
- **AND** the comparer's completeness accounts for every planned capture

#### Scenario: Fixture with a linked character file
- **WHEN** a fixture's contact or spirit names a linked character file
- **THEN** the fixture test fails and names the fixture and the link

### Requirement: The capture runner fingerprints its environment on request
The capture runner SHALL accept `--environment-fingerprint-file <path>`. It SHALL write to that file the lowercase hexadecimal SHA-256 of the lines the canonical capture cache's key reads from the machine (the screens with their per-monitor scale, the system scale, the OS build and patch level, the cultures, the Windows colour, theme, font smoothing, window metric, text scale and high contrast settings, the app's own options and the runner's assemblies), and exit with 0 without staging, running or writing anything else. Two runs on an unchanged machine SHALL write the same value, and a change to any of those inputs SHALL change it. A file that cannot be written SHALL end with status 3.

#### Scenario: Fingerprint requested
- **WHEN** the capture runner runs with `--environment-fingerprint-file <path>`
- **THEN** the file holds one 64-character hexadecimal SHA-256
- **AND** the exit status is 0 and no run folder is created

#### Scenario: Unchanged machine
- **WHEN** the option runs twice with no change to the machine or the runner
- **THEN** both files hold the same value

#### Scenario: Unwritable file
- **WHEN** the file's folder does not exist
- **THEN** the runner prints the error and exits with status 3

### Requirement: The candidate's UI trees are recorded on request
With `--ui-tree`, the capture runner SHALL record after each performed capture of the candidate side, before the capture is recorded, the UI Automation tree of the captured window (the active window) as shown: every element of the control view that is not off screen, in depth-first order, with its parent's index, automation ID, name, control type, class name, enabled state and bounds. The tree SHALL be read before the capture's image is written, so a tree that cannot be read leaves no image of the failed capture. It SHALL write the tree to `ui-trees/<case>/<capture>.json` in the run folder (`parity-ui-tree.schema.json`) and name the folder in the summary's `uiTrees`, which SHALL be absent without the option or when the run ended with a setup error. A tree that cannot be recorded SHALL fail its capture action with the reason, like any other failed action, so coverage is invalid and the run's status is 2. The canonical side, live or from the cache, SHALL record no tree, and the option SHALL NOT change the canonical cache's key or entries. The timing decorator SHALL measure each recording as operation `uiTree`.

#### Scenario: Trees recorded
- **WHEN** a case runs with `--ui-tree` and its candidate side performs captures `common` and `skills`
- **THEN** the run holds `ui-trees/<case>/common.json` and `ui-trees/<case>/skills.json`, and the summary's `uiTrees` is `ui-trees`

#### Scenario: Recording fails
- **WHEN** reading the tree throws after the `skills` capture
- **THEN** that capture action is `failed` with the reason, the rest of the side is `not-run` and the run exits with 2

#### Scenario: Without the option
- **WHEN** a run has no `--ui-tree`
- **THEN** it writes no tree and the summary has no `uiTrees`

### Requirement: Actions edit values, press buttons and select items
A case action of type `setValue` SHALL name a `control` and a `value`, `click` a `control`, and `selectItem` a `control` and an `item`; the loader SHALL fail when an action lacks a field its type requires or has one it does not take. The control SHALL be the first element of the active window whose UI Automation ID is the control name and that is on screen and enabled; none SHALL fail the action naming the control and the window. `setValue` SHALL set the control's text (that of an edit box of several lines by replacing all of it as typing would, so that the app is told), or, for a control that is not an edit box such as a numeric up-down, the text of its first child window that is one, then move focus out of the control with Tab, and SHALL fail when the control held the value before or does not hold exactly the value afterwards. `click` SHALL invoke a button, toggle a check box or select a radio button, and SHALL fail for a control that supports none of these. `selectItem` SHALL select the item whose name is `item` among the control's descendants, looking for up to 2 s in a combo box it had to open, and SHALL fail when there is no such item, when it was already selected or when it is not selected afterwards. None of these actions SHALL move the pointer.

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

### Requirement: Context menus open without the pointer
A `contextMenu` action SHALL name a `control` and MAY name an `item`. It SHALL focus the control and press the context menu key, so that WinForms shows the menu of a tree view's selected node or of the control, and wait for the menu, which is the process's visible top-level window other than the active window that holds menu items. With an `item` it SHALL invoke the menu item whose name, without accelerator ampersands, is `item`. Without an `item` it SHALL read the menu window's class and, as its automation ID, the `Name` a WinForms window answers `WM_GETCONTROLNAME` with (of another window, the automation ID UI Automation reports), its bounds, the name, enabled state and bounds of each of its own items that is on screen, and its picture, taken once two in a row are the same; close the menu with nothing invoked; and keep what it read for the next capture. That capture SHALL draw the menu's picture over the active window's picture where the menu stood, and its recorded UI tree SHALL hold, under the root, a `ControlType.Menu` node with the menu window's automation ID and class, with a `ControlType.MenuItem` node for each item under it. Any other action but `wait` and `waitFor` SHALL forget a menu that no capture has shown, and a capture SHALL fail when another window became active since the menu opened. The action SHALL fail when no menu opens within 5 s, the menu has no such item, the menu cannot be read or pictured, or a menu opened without an `item` is still on screen after it was closed, and SHALL close a menu it opened without invoking anything when it fails. It SHALL NOT move the pointer.

#### Scenario: Plugin added from the gear tree
- **WHEN** a case selects a gear item in `treGear` and performs `contextMenu` with item `Add as Plugin`
- **THEN** the gear selection dialog is the active window

#### Scenario: Missing menu item
- **WHEN** the menu that opens has no item named `item`
- **THEN** the action is `failed` listing the items the menu has
- **AND** no menu stays open

#### Scenario: A shown menu
- **WHEN** a case performs `contextMenu` on `treQualities` without an `item` and then captures
- **THEN** the picture shows the window with the menu drawn over it, the tree holds the menu and its items, no item was invoked and no menu stays open

#### Scenario: A shown menu without a name
- **WHEN** the WinForms menu window of a `contextMenu` without an `item` gives no name, as one a .NET Framework app creates in a container
- **THEN** the menu is shown by the next capture with an empty automation ID in its tree

#### Scenario: A shown menu that does not close
- **WHEN** the menu of a `contextMenu` without an `item` is still on screen after it was closed
- **THEN** the action is `failed`

#### Scenario: No menu to show
- **WHEN** a case performs `contextMenu` without an `item` on a control that opens no menu
- **THEN** the action is `failed`

#### Scenario: An action before the capture
- **WHEN** a `click` follows a `contextMenu` without an `item` and then a capture is taken
- **THEN** the capture shows no menu

### Requirement: A save and reload round-trips the character
A `saveReload` action, which takes no field, SHALL activate the main window, focus the status bar, set the character file's last-write time to a fixed past time and press Ctrl+S. It SHALL fail when the file's write time does not change within 10 s, and SHALL wait until the app has handled a sent message and, for up to 10 s of its own, until no process holds the file open; it SHALL fail when a process still holds the file after that. It SHALL then close the main window and fail when the process has not exited within 30 s. It SHALL then start the app on the same file and wait for it as at startup, startup delay and character form included, and later actions SHALL act on the new process. The saved file SHALL stay in the run folder.

#### Scenario: Round-trip
- **WHEN** a build case edits the character's name, performs `saveReload` and captures `character-info`
- **THEN** the capture shows the edited name, read from the saved file by a new process

#### Scenario: Close asks a question
- **WHEN** the app does not exit within 30 s after saving
- **THEN** the action is `failed` with that reason and the side ends by closing the process

#### Scenario: Nothing was written
- **WHEN** the file's write time is unchanged 10 s after Ctrl+S
- **THEN** the action is `failed` and the app is not restarted

#### Scenario: The file stays open
- **WHEN** a process still holds the saved file open 10 s after the app has handled a sent message
- **THEN** the action is `failed` with a reason that names the file, and the app is not closed

### Requirement: Rich scenarios are declared in their own case file
`parity/cases/rich-scenarios.json` SHALL hold scenario entries on suite fixtures, with the suite's startup delay and settle time, that use the new actions: an edit of the character's name, a change of an attribute value, a gear selection dialog opened by a button and one opened from a context menu, each captured with the dialog open and after it closes, and a save and reload in build mode and in career mode. Every scenario SHALL capture before each `setValue`, `click` and `selectItem`, so the coverage manifest can prove its bindings.

#### Scenario: Running the rich scenarios
- **WHEN** a contributor runs `npm start -- --case-file parity/cases/rich-scenarios.json` with the suite's overlay
- **THEN** every scenario runs on both executables with execution outcomes and visual results reported apart

### Requirement: Message boxes are answered by their buttons
A case action of type `answerMessageBox` SHALL name a `button`, one of `OK`, `Cancel`, `Yes`, `No`, `Abort`, `Retry` and `Ignore`. It SHALL act on the active window when that is a standard message box of the app, and press the button with that role. It SHALL fail with the kind `no-message-box` when the active window is not a message box, and with `not-found` when the message box has no such button; it SHALL then leave the message box open. It SHALL wait, as the other acting actions do, until the call returns or the active window changes. It SHALL NOT move the pointer.

#### Scenario: Confirming a karma expense
- **WHEN** a career case clicks `cmdImproveBOD`, the app asks for confirmation, and the case performs `answerMessageBox` with `Yes`
- **THEN** the message box closes, the karma is spent, and the action is `performed`

#### Scenario: No message box
- **WHEN** `answerMessageBox` runs while the character form is the active window
- **THEN** the action is `failed` with the kind `no-message-box`

### Requirement: The blink of the text cursor does not decide captures
While the text cursor of the captured window's thread is shown by the app, the capture runner SHALL paint its place in each picture black, in the pictures it compares to find an unfinished paint as well, so that a picture is the same in both halves of the cursor's blink. It SHALL NOT wait for a phase of the blink, since Windows does not tell in which half a cursor is. It SHALL find that place in the pixels of the window itself, which are not those of the screen for an app that Windows scales. It SHALL paint only the part of the cursor that is not scrolled out of view, and no cursor that the app hides. When the window is not the foreground window after the pictures, the runner SHALL activate it and take them again, and after three such attempts SHALL fail the capture action with a `window-activation:` reason. The cache key's format version SHALL change whenever this changes.

#### Scenario: Focused text box
- **WHEN** a capture shows a dialog whose text box has the focus, at any moment of the cursor's blink
- **THEN** the capture shows the text cursor, on both sides

#### Scenario: Scaled screen
- **WHEN** the screen is at 200 % and Windows scales the app
- **THEN** the cursor is painted where the picture shows it

#### Scenario: Another text box has the focus
- **WHEN** an empty text box has the focus on one side and another empty one on the other
- **THEN** the captures differ

#### Scenario: No text cursor
- **WHEN** the captured window has no text cursor
- **THEN** the capture is not delayed

### Requirement: Captures do not depend on earlier input, the time or an unfinished paint
Before each capture, after the last activation of the captured window, the capture runner SHALL hide the focus rectangles and underlined access keys of that window and of every window inside it. While it takes the capture, every visible date and time picker of the window whose time lies between the first start of the app in this case and now, give or take a minute, SHALL show 23 November 2010, 15:45; the app's own value SHALL NOT change, no event SHALL reach the app, and the picker SHALL show its own time again afterwards, also when the capture fails. A picker with another time or none, or that does not allow the fixed time, SHALL be left as it is. In the same way, every text of the rows in view of a list that is a date and time in that range SHALL show the fixed time during the capture and its own again afterwards, and every other text SHALL be left as it is. The runner SHALL then have what the app marked to be painted painted, and SHALL take pictures of the window 50 ms apart until two in a row are the same, for at most 3 seconds; only then SHALL it take the capture. When the window is not the foreground window before or after the capture, the runner SHALL activate it and repeat all this, and SHALL fail the action after three such attempts; when the pointer was moved, it SHALL fail the action. The cache key's format version SHALL change whenever any of this changes.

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

### Requirement: The capture runner is told which app it runs
The capture runner SHALL know no app by itself. A run, and a request for the environment's fingerprint, without the options each needs (`--canonical-exe` and `--canonical-sha256` for a run, `--app-registry-key` for both) SHALL be a setup error that names the missing option, before anything is staged or written. `--canonical-sha256` SHALL take 64 lower-case hexadecimal digits and `--support-files` names without a folder. The candidate SHALL be the canonical executable's file name in `out/candidate/bin/` unless `--candidate-exe` names another. `npm run parity` SHALL give the options from the repository's adapter, and one given after it SHALL replace the adapter's.

#### Scenario: A run without the hash
- **WHEN** the capture runner starts without `--canonical-sha256`
- **THEN** it exits with status 3, names the option and creates no run folder

#### Scenario: A support file outside
- **WHEN** `--support-files` holds `../outside`
- **THEN** the command line is a setup error

### Requirement: A hover shows a control's tooltip in the next capture
A case action of type `hover` SHALL name a `control`. It SHALL rest the mouse pointer in the middle of that control, for a tree view of its selected node, on the active window until a tooltip with a text shows, for about 5 s at most. It SHALL fail, with the pointer back on its spot on the title bar, when none shows, when the tooltip only repeats the name of the tree's selected node, when the tree has no selected node on screen, and when the mouse does not reach the middle of the control. The next capture SHALL raise the tooltip once more and show it over the window at its place on screen, and the UI tree of that capture SHALL hold the tooltip as a node of the type `ControlType.ToolTip`; that capture SHALL fail when the tooltip does not come back or another window became active. Until then, the check before a capture SHALL expect the pointer on the control. The pointer SHALL go back to its spot before the action that follows that capture, and before any action that changes the app. A hover SHALL NOT count as an action that changes the character.

#### Scenario: Tooltip of a label
- **WHEN** a case hovers a label that has a tooltip and then takes a capture
- **THEN** the capture shows the tooltip and its UI tree holds the tooltip's text

#### Scenario: Control without a tooltip
- **WHEN** a case hovers a control that has no tooltip
- **THEN** the action fails with the kind `no-change`
- **AND** the pointer is back on the title bar

#### Scenario: Name of a tree node that is cut off
- **WHEN** a case hovers a tree whose selected node has no tooltip of its own, and Windows shows the node's name because it is cut off
- **THEN** the action fails with the kind `no-change`

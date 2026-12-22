## ADDED Requirements

### Requirement: The blink of the text cursor does not decide captures
Before each capture, when the thread of the captured window has a text cursor and text cursors blink, the capture runner SHALL wait until the cursor turns visible or has been visible for longer than its blink time, and SHALL then capture. It SHALL go on without a visible cursor after four blink times. When the window is not the foreground window after the wait, the runner SHALL activate it and wait again, and after three such waits SHALL fail the capture action with a `window-activation:` reason. The cache key's format version SHALL change whenever this wait changes.

#### Scenario: Focused text box
- **WHEN** a capture shows a dialog whose text box has the focus and the cursor is hidden at that moment
- **THEN** the capture is taken once the cursor appears, on both sides

#### Scenario: No text cursor
- **WHEN** the captured window has no text cursor
- **THEN** the capture is not delayed

## MODIFIED Requirements

### Requirement: The pointer position does not decide captures
Once the app's main window is maximized and its bounds are stable, the capture runner SHALL move the mouse pointer to the middle of the window's title bar, before the startup delay. Before each capture it SHALL check that the pointer is still there; if it is not, or if it cannot be moved or read, the capture action SHALL fail with a reason that starts with `pointer:`. A side that such a failure stopped SHALL run again, up to three times, after the pointer has rested for 10 s or 2 minutes have passed: its captures and UI trees SHALL be deleted, the character copy restored from the fixture and the app started anew. The side's outcomes SHALL be those of its last run, and the summary SHALL list the failures of the interrupted runs in the side's `interruptions`. No other failure SHALL be repeated. The cache key's format version SHALL change whenever this placement changes.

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

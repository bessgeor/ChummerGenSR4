## MODIFIED Requirements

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

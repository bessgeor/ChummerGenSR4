## MODIFIED Requirements

### Requirement: Every action gets exactly one execution outcome
For each case and each side, the runner SHALL record exactly one outcome for every expanded action, indexed contiguously from zero: `performed`, `failed`, `optional-absent`, `skipped-optional`, `filtered` or `not-run`. A failed action SHALL stop that side of the case, and the remaining actions of that side SHALL be recorded as `not-run`. An absent optional tab SHALL NOT be recorded as a failure, and a failed required action SHALL NOT be recorded as a skip. At the start of a side and before each action, each attempt to bring the app's window to the foreground SHALL apply to the window the app shows then; an app that has exited, or that shows no window for 10 s after it had shown one, SHALL fail the side.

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

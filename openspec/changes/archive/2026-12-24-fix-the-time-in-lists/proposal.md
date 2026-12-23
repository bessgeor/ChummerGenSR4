## Why

A career character's karma and nuyen lists get a row with the current time whenever something is bought, sold or improved. The two sides run at different times, so a capture of such a row never matches, whatever the app does. The first case that adds a karma entry was reported as a difference in every round.

A text box of several lines, such as the notes and the background, could not be edited by a case at all: UI Automation gives it no value to set.

A run could also hang for good. Before a capture the runner moves the focus to the status bar. In the skill list, the specialization box asks whether to spend karma when it loses the focus, so that call did not return until someone answered the box.

## What Changes

- During a capture, a list row that shows a date and time from this run shows the fixed time the date pickers already show. The app's own data does not change.
- `setValue` works on a text box of several lines.
- A dialog that opens because a control loses the focus before a capture is captured, and the case goes on.
- An action that does not end within 5 minutes fails and the app is ended, whatever it hangs on.

## Capabilities

### Modified Capabilities
- `visual-parity-capture`: the fixed time covers lists, and `setValue` covers text boxes of several lines, and no action can hang a run.

## Impact

`parity/src/Parity.Capture`. Canonical captures are taken again, because the cache key's format version changes.

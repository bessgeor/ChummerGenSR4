# Proposal

## Why

Some captures differ between the two sides whatever the app does. Windows shows focus rectangles and underlined access keys in a dialog only when the last input before it opened was a key, a picker that starts at the current time shows when the capture ran, and a window can be captured while it is still painting.

## What Changes

- Every capture hides the focus rectangles and underlined access keys of its window.
- During a capture, a date and time picker that shows the current time shows a fixed one. A picker with any other time is left alone, and the app's own value does not change.
- A capture is taken only when two pictures in a row are the same.

Area: parity tooling. Evidence: tests on real Windows Forms windows and message boxes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `visual-parity-capture`: captures that do not depend on earlier input, the time or an unfinished paint.

## Impact

- Canonical captures stored in a cache before this change are not used again.

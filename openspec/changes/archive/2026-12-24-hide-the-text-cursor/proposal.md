# Hide the text cursor in captures

## Why

Twice in one day a dialog with a focused, empty text box differed by the 13 pixels of its blinking text cursor, and the same case was identical when it was repeated. The capture runner waited until Windows called the cursor visible. Windows says that of a blinking cursor in both halves of its blink, so the wait was only a fixed delay, which mostly but not always ended in the same half on both sides.

## What Changes

- The runner hides the cursor of the captured window while it takes the pictures, and shows it again afterwards.
- The wait for the cursor goes, which also saves about 0.7 s for each capture with a focused text box.
- The cache key's format becomes 6, so the canonical side of every case is captured once more.

## Capabilities

### New Capabilities

### Modified Capabilities

- `visual-parity-capture`: no capture shows a text cursor.

## Impact

- `parity/src/Parity.Capture/Ui/TextCursor.cs` replaces `CaretPhase.cs`; `ChummerSession.cs`, `CacheKeyBuilder.cs`.
- `CaptureStateTests.cs`, `AGENTS.md`.

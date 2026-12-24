# Paint the text cursor in captures

## Why

Twice in one day a dialog with a focused, empty text box differed by the 13 pixels of its blinking text cursor, and the same case was identical when it was repeated. The capture runner waited until Windows called the cursor visible. Windows says that of a blinking cursor in both halves of its blink, so the wait was only a fixed delay, which mostly but not always ended in the same half on both sides.

## What Changes

- The runner paints the place of the cursor black in each picture, so a picture is the same in both halves of the blink. Hiding the cursor does not work: Windows lets only the app itself do that.
- The wait for the cursor goes, which also saves about 0.7 s for each capture with a focused text box.
- The cache key's format becomes 6, so the canonical side of every case is captured once more.

## Capabilities

### New Capabilities

### Modified Capabilities

- `visual-parity-capture`: every capture shows the text cursor of a focused text box.

## Impact

- `parity/src/Parity.Capture/Ui/TextCursor.cs` replaces `CaretPhase.cs`; `ChummerSession.cs`, `CacheKeyBuilder.cs`.
- `CaptureStateTests.cs`, `AGENTS.md`.

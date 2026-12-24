# Verification

- A probe on a focused text box: with the old wait, 3 of 25 pictures lacked the cursor although Windows called it visible before and after each of them; with the cursor hidden, all 25 were the same.
- `CaptureStateTests` take pictures at 16 moments after a text box got the focus. Without hiding, they differ; with hiding, they are all the same. The cursor is shown again afterwards, also after a failed capture.
- The hosted desktop tests `CaptureStateTests`, `ControlActionTests` and `FocusDialogTests` pass (39 tests).
- Not verified: a whole live run of the character cases with this change. The next one captures every case again.

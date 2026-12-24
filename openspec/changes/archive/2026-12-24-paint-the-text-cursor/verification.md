# Verification

- A probe on a focused text box: with the old wait, 3 of 25 pictures lacked the cursor although Windows called it shown before and after each of them.
- `CaptureStateTests` take pictures at 16 moments after a text box got the focus. Without the paint they differ; with it they are all the same, and the same as a picture of the lit cursor. Pictures of two empty text boxes differ by which one has the focus.
- The hosted desktop tests `CaptureStateTests`, `ControlActionTests` and `FocusDialogTests` pass (39 tests).
- Live, on the original and the current app: the case that had differed ran twice, its captures were identical, and all four pictures of the dialog show the whole cursor.
- Not verified: a whole live run of the character cases with this change. The next one captures every case again.

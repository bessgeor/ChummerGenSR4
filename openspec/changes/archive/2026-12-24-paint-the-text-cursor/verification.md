# Verification

- A probe on a focused text box: with the old wait, 3 of 25 pictures lacked the cursor although Windows called it shown before and after each of them.
- `CaptureStateTests` take pictures at 16 moments after a text box got the focus, of a window at the screen's scale and of one that Windows scales. Without the paint they differ; with it they are all the same, and the same as a picture of the lit cursor. The cursor is found inside the empty text box that has the focus, and not found when it is scrolled out of view.
- The hosted desktop tests `CaptureStateTests`, `ControlActionTests` and `FocusDialogTests` pass (42 tests) on a screen at 200 %.
- Live, on the original and the current app at 200 %: with the paint made red for one run, the red pixels in the dialog that had differed were exactly the 13 of its text cursor, on both sides. With the black paint the captures were identical.
- Not verified: a whole live run of the character cases with this change. The next one captures every case again.

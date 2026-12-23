# Verification

- `dotnet test parity/tests/Parity.Tests` passes (363), with an action that never returns and a filtered capture that still moves the focus.
- `CaptureStateTests`, `ControlActionTests` and `FocusDialogTests` in `Parity.Hosted.Tests` pass on the desktop (37), for the first commit of this change; the run after the review's corrections is recorded in the pull request.
- Three cases ran live on both sides, 41 times: a new karma entry, a text set in the game notes, and a specialization whose box asks about karma when it loses the focus, answered with `No` afterwards. All captures that were compared are the same in every pixel. One side of one run failed: finding the status bar counted against the time allowed for moving the focus. It no longer does, and two runs after that passed.
- Not verified: the rest of the suite with these captures.

# Verification

- `dotnet test parity/tests/Parity.Tests` passes, with `StillPictureTests`.
- `CaptureStateTests` in `Parity.Hosted.Tests` pass on the desktop: a real message box with and without the cues, a picker that shows the fixed time during the capture only, one with another time that stays, and a picker that gets its time back after a failed capture.
- The capture runner ran three cases live on both sides whose message box or expense dialog had differed: `frmcareer-cmdimprovestr-click-a11b5e12`, `frmcareer-cmdkarmagained-click-b6bc563a` and `frmcareer-cmdnuyengained-click-af017d3e`. Execution: 6 sides, no failures, coverage valid. Visual: 9 of 9 captures are the same in every pixel.
- Not verified: the rest of the suite with these captures.

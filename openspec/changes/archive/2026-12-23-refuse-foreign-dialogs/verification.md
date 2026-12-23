# Verification

- `ActiveWindowTests` in `parity/tests/Parity.Tests` cover the resolution against a stand-in window graph: a dialog of another process is an interruption, one that closes meanwhile is not, and the app's own dialogs are followed as before.
- Two cases that open dialogs of the app ran live on both sides: no execution failures, 4 of 4 captures the same.
- Not verified: a real prompt of another program during a run. The cause is known from the capture of such a prompt and the failure after it.

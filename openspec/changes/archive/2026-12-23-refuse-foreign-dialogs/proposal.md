## Why

Windows lets a program open a dialog on whatever window is in front. When a program asked for a Windows sign-in during a run, the prompt was owned by the app's window and disabled it, just as a dialog of the app does. The capture runner took it for the app's own dialog: it captured the prompt, reported a visual difference, and failed the case because the prompt has no tabs. A change that was fine was rejected for it. A later action could even have sent input to the prompt.

## What Changes

- A dialog of another process on the app's window is never captured or acted on. It fails the action as an interruption that names the dialog, and the side runs again like after any other one.

## Capabilities

### Modified Capabilities
- `visual-parity-capture`: a side also runs again after another program's dialog disabled the app's window.

## Impact

`parity/src/Parity.Capture/Ui`. Canonical captures are taken again, because the runner is part of their cache key.

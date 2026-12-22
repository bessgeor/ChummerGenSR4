# Proposal

## Why

Three things that say nothing about a patch rejected correct ones: the mouse pointer moved by two pixels during one of 325 captures, which made the whole level an execution failure without a next attempt; the blinking text cursor was in one side's capture and not in the other's; and a dialog that shows the current time never matches a stored canonical capture.

## What Changes

- The capture runner runs a side again that a moved pointer stopped, up to three times, from the original character and after the pointer rests. The summary lists the interrupted runs. Every other failure stands.
- It captures a window with a blinking text cursor once the cursor appears. The canonical cache's format version changes, so stored canonical sides are captured again.
- What still differs in a narrow check is captured again with both sides live, up to three times, and so are the captures of the cluster itself in a widening level. A capture of the cluster is cleared only by a match.

Area: tooling only (`parity/`, `contracts/`, `workflow/`). Evidence: unit tests of the repeat, the cursor wait and the retakes, and a hosted test of the cursor wait on a real text box.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `visual-parity-capture`: interrupted sides and the text cursor.
- `isolated-repair`: retakes in the narrow check.
- `deterministic-widening`: retakes of the cluster's own captures.

## Impact

- `summary.json` has an optional `interruptions` per side; older summaries stay valid.
- The first run after the change captures every canonical side live.
- No dependency changes.

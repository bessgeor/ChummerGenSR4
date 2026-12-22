# Proposal

## Why

A capture whose size differs from the canonical one is only listed: triage puts it under the other findings, no model looks at it, and it keeps the thread from discovering. A recorded run over 134 cases ended that way with 50 dialogs that are a few pixels higher on the candidate.

The same run spent model jobs on three differences of one case each. Two of them ended without an explanation, and the check capture showed the third one no longer: a focus border had been drawn in one capture and not in the other. A second capture tells such a one-off from a lasting difference for no model time.

## What Changes

- Triage makes size differences members of clusters. Members with the same change of size in the same band of rows are one cluster, so a cause that resizes many windows costs one diagnosis.
- Diagnosis, repair and review get both whole captures and both sizes of such a member, and a prompt section that says what the evidence holds. It names no cause.
- Widening classifies a capture as `improved` when its size came nearer to the canonical one. Without that a fix of a size would be rejected for every capture that also differs elsewhere.
- A `retake` node after triage captures the clusters that only one case shows once more, both sides live, and drops those that do not come back. A dropped cluster stays in `triage.json`, is listed in `retake.json`, ends `not_reproduced` and is recorded in the store. When other captures show it again it is diagnosed without another retake, so a difference that shows up some of the time is not hidden.
- Dropped clusters do not keep a thread from discovering.

Area: tooling only (the `workflow/` workspace). The Chummer app, `bin/`, the capture runner, the comparer and the contracts are untouched. Evidence: unit and graph tests, and triage of the recorded run with the new code.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `parity-workflow`: size differences are clustered; the retake after triage.
- `discrepancy-diagnosis`: the context of a size difference; no job for a dropped cluster.
- `deterministic-widening`: the attribution `improved`.
- `self-fixing-loop`: the disposition `not_reproduced`.
- `bounded-self-tuning`: records about size differences do not make an automatic tuning due.
- `interaction-discovery`: dropped clusters do not prevent discovery.

## Impact

- A new thread's `triage.json` lists no `size-mismatch` finding; documents of earlier threads still parse. An unfinished thread that triaged before keeps its triage.
- A thread with clusters that one case shows needs the desktop once more before its first model job.
- No dependency changes.

# Proposal

## Why

A widening level captures up to several hundred screens and fails on the first one that differs without a baseline difference. Some screens differ once in a while for reasons no patch has: a button's highlight border is drawn in one capture and not in the other. In a recorded run a correct patch was rejected at `mode` for two such captures out of 325, after 40 minutes on the desktop. With that rate hardly any patch passes all levels.

## What Changes

- When 1 to 20 rows would fail a level and none belongs to the cluster, their captures are taken again with the widened build, both sides live, up to three times. A row within the threshold in one of them, or differing only as the accepted source does, becomes `not-reproduced`, stays among the level's findings and does not fail the level. A row that differs every time fails it as before.
- Each retake is reported like the baseline capture, its execution apart from what it showed. One with execution failures shows nothing and does not decide the level.

Area: tooling only (the `workflow/` workspace). The Chummer app, `bin/`, the capture runner, the comparer and the contracts are untouched. Evidence: graph tests, and the two captures of the recorded run.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deterministic-widening`: the retake of a level and the attribution `not-reproduced`.

## Impact

- A level that would fail costs up to three more runs of at most 20 captures.
- A level stored before this change has no retake and is not judged again; a thread that continues uses the retake from its next level on.
- No dependency changes.

## MODIFIED Requirements

### Requirement: Visual results are reported apart from execution outcomes
For every capture name produced by either side of a case, the runner SHALL write a result row. The row carries the pixel difference ratio, exact enough that one differing pixel of any window is above zero, the threshold, the capture paths and a pass flag. Unless `--threshold` allows more, a row SHALL pass only when no pixel differs, whatever the size of the window. A capture that only one side produced, while the other side's action did not fail, SHALL be a failing row with reason `missing-canonical` or `missing-candidate`. Captures missing because of an execution failure SHALL produce no visual row. The exit status SHALL distinguish all-pass (0), visual differences only (1), execution failures (2) and setup errors (3).

#### Scenario: Visual difference without execution failure
- **WHEN** every action performs and one capture differs beyond the threshold
- **THEN** that row fails with reason `visual-difference`
- **AND** the summary reports zero execution failures
- **AND** the runner exits with status 1

#### Scenario: Summary and results are written
- **WHEN** a run finishes with status 0, 1 or 2
- **THEN** `summary.json` conforms to `parity-capture-summary.schema.json`
- **AND** `results.json` conforms to `parity-capture-results.schema.json`

#### Scenario: One changed character in a large window
- **WHEN** both sides capture a window of 3840 x 2160 pixels and one character in it differs
- **THEN** the row fails with reason `visual-difference` and a difference above zero

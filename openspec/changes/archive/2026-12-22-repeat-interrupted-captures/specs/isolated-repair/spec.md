## MODIFIED Requirements

### Requirement: An attempt is checked narrowly on the desktop lane
An attempt that built SHALL be checked by one capture runner call on the desktop lane with the attempt's executable as the candidate, the cluster's cases and captures, and the thread's case file, settings overlay, threshold and canonical cache; it SHALL NOT reuse or record a capture step. When the run exits with 1 with valid coverage and between 1 and 20 captures differ, their cases and captures SHALL be captured again with both sides live, at most three times in all, each time only what still differs; a capture within the threshold in a retake SHALL count as passed and name that run. A retake with exit 2 or invalid coverage SHALL be reported and SHALL change nothing. The attempt SHALL pass only when the run's coverage is valid, it did not exit with 2, and no capture still differs; one that does SHALL reject it at stage `check` listing each such case and capture with its difference in the first run. Exit 2 or invalid coverage SHALL reject it at stage `check` as an execution failure, reported apart from its visual result, and SHALL make the run's status 2. Exit 3 SHALL be a setup error.

#### Scenario: Discrepancy gone
- **WHEN** the narrow check of an attempt exits with 0 with valid coverage
- **THEN** the attempt passes, and its archive names the check's run folder

#### Scenario: Still different
- **WHEN** a capture of the narrow check and of its three retakes fails with a visual difference
- **THEN** the attempt is rejected at stage `check` naming that case and capture and its difference, and the run's status is not raised by it

#### Scenario: Check lost to an execution failure
- **WHEN** the narrow check exits with 2
- **THEN** the attempt is rejected at stage `check` as an execution failure, the report prints the check's execution outcome apart from its results, and the run exits with 2

#### Scenario: A clock in the capture
- **WHEN** a dialog that shows the time differs from the stored canonical capture only by the time, and a live retake shows the same time on both sides
- **THEN** the attempt passes, and its archive names the retake that cleared the capture

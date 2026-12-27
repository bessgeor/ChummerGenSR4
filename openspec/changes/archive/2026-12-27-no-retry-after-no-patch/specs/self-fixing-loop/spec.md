## MODIFIED Requirements

### Requirement: A rejected attempt is followed by a next attempt
After widening finished, or after repair finished when widening is off, the workflow SHALL start a next repair attempt for each cluster that is retryable, and SHALL widen each next attempt that passes. A cluster SHALL be retryable only when its latest repair attempt was rejected, or passed and its widening was rejected; when that rejection was not an execution failure (a narrow check with status 2 or invalid coverage, or a level or baseline capture with execution failures) and not at widening stage `apply` or `promote`; when not every try of that attempt ended with a repair job's answer `no_patch` (the answer of a planned attempt's subtask speaks only against that plan); when its finished attempts are fewer than `repair.maxAttempts` (from the profile, default 2; 1 for a thread whose stored options lack it); and when the thread's charged model time is below the run budget. A repair job that failed with `invalid_output` or `refused`, or that was not started for the budget, SHALL NOT be retried. Next attempts SHALL repeat until no cluster is retryable. A resumed thread SHALL NOT start a next attempt again that it already started.

#### Scenario: Rejected at the narrow check
- **WHEN** a cluster's first attempt is rejected at stage `check` with a visual difference and `repair.maxAttempts` is 2
- **THEN** a second attempt of that cluster runs with its own record and archive `attempt-2`
- **AND** no third attempt runs when the second is rejected too

#### Scenario: Rejected by widening
- **WHEN** a cluster's attempt passes and its widening is rejected at the `character` level with an `introduced` row
- **THEN** a next attempt runs, and when it passes it is widened on the source accepted at that time

#### Scenario: Execution failure
- **WHEN** an attempt's narrow check, or a level run of its widening, ends with status 2
- **THEN** the cluster gets no next attempt and the run's status is 2

#### Scenario: Budget spent
- **WHEN** a cluster's attempt is rejected at stage `check` after the thread's model time reached the run budget
- **THEN** no next attempt starts and the cluster's disposition is `budget_exhausted`

#### Scenario: No patch found
- **WHEN** the repair job of a cluster's only try answers `no_patch` and `repair.maxAttempts` is 2
- **THEN** the cluster gets no next attempt and ends as `repair_rejected` with that answer as its reason

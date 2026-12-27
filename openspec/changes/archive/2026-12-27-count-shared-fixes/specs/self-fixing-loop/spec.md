## MODIFIED Requirements

### Requirement: Every cluster ends at a disposition
When the run concludes, every cluster of the thread's `triage.json` SHALL have exactly one disposition: `not_reproduced`, with the stage `retake` and the reason of `retake.json`, when the retake dropped it; else `fixed` when its widening was promoted and its fix was merged into the branch the thread started on (or was promoted in a thread stored before merging existed); `merge_failed` when its widening was promoted and its fix was not merged; a cluster whose widening ended `covered` SHALL be `fixed` or `merge_failed` as the fix that covers it, naming its cluster; else `budget_exhausted` when its diagnosis or repair is `budget_exhausted` or it was retryable but for the spent budget; else `not_diagnosed`, `diagnosis_failed`, `abstained`, `refuted`, `undecided` (also without a check), `not_repaired`, `repair_failed`, `repair_rejected`, `not_widened` or `widening_rejected` after the stage where it stopped. Each disposition SHALL carry the cluster's number of attempts, the stage and reason of its latest rejection or failure (none for a `fixed` cluster, which carries the commit of its fix and its merge commit instead; its earlier rejections stay in `repair.json`); a `merge_failed` cluster SHALL carry the stage `merge`, the reason and the commit of its fix.

#### Scenario: One fix for two clusters
- **WHEN** the first cluster's fix was promoted and merged and the second ended `covered` by it
- **THEN** both are `fixed` with the same commit and merge commit, the second naming the first, and one fix was merged

#### Scenario: Refuted and fixed clusters
- **WHEN** a thread's check refutes one cluster and another cluster's attempt is promoted and merged
- **THEN** the first cluster's disposition is `refuted` with 0 attempts and the second's is `fixed` with its commit and merge commit

#### Scenario: A next attempt refused at the budget
- **WHEN** a cluster's first attempt was rejected at stage `check` and its next attempt is refused because the run budget is spent
- **THEN** its disposition is `budget_exhausted` with 1 attempt and the stage `check` and reason of the rejection

#### Scenario: Diagnosis turned off
- **WHEN** `npm start -- --no-diagnosis` triages two clusters
- **THEN** both dispositions are `not_diagnosed`

#### Scenario: Dropped by the retake
- **WHEN** the retake did not show a cluster again
- **THEN** its disposition is `not_reproduced` with 0 attempts and the stage `retake`, and the outcome is not `verified_for_scope`

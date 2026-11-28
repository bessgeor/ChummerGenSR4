## ADDED Requirements

### Requirement: The goal loop's planner and judge are evaluated job kinds
`plan` and `judge` SHALL be evaluated job kinds with a prompt version each. `npm run eval` SHALL freeze datasets from their records, score eval runs on them by the labels the goal loop writes, compare eval runs and finished goal runs with paired comparisons, and issue certificates; `npm run eval -- tune` SHALL accept them as tuning targets. A goal run with `--unattended` SHALL require a current certificate for the planner's prompt version.

#### Scenario: A dataset of plans
- **WHEN** `npm run eval -- freeze --job plan --name plans` runs after goal runs recorded plans
- **THEN** the dataset holds each recorded plan with its label, and an eval run on it reports the share of plans that merged and their mean metric delta

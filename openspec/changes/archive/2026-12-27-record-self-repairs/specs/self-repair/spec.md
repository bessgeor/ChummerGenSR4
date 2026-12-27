## ADDED Requirements

### Requirement: A repair is recorded as an OpenSpec change
The commit of a repair that the loop merges itself SHALL also hold an archived OpenSpec change of its own in `openspec/changes/archive/`, whose proposal says `Origin: evolution`. The program SHALL write it without a model job, from the plan, the change, the review and the checks, after these passed, and SHALL name what only CI and the loop's next run can show as unverified. The pinned OpenSpec CLI SHALL create, strictly validate and archive it outside the checkout. It SHALL alter no spec, and SHALL count neither toward the size of the repair nor against its reach. A text of a job that names something of the machine SHALL be left out. When the CLI fails, nothing SHALL be published.

#### Scenario: A repaired failure
- **WHEN** a repair is approved and its checks passed
- **THEN** its one commit holds the code, the new test and an archived change with a proposal, a design, tasks and a verification
- **AND** the proposal says `Origin: evolution`

#### Scenario: A cause that names the machine
- **WHEN** the plan's cause holds the name of the machine
- **THEN** the proposal says that the text was left out

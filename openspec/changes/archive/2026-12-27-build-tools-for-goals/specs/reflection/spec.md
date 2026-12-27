## MODIFIED Requirements

### Requirement: A job's cost belongs to the goal it worked for
The goal of a job SHALL be the one its thread worked on. The job's record SHALL name it, or null for none; for a record stored before that, it SHALL be read from the thread's outcome. While that goal waits for its coverage goal, the thread's discovery and the abilities built for its coverage SHALL belong to the coverage goal. The jobs that build a tool for a finding SHALL belong to the goal whose runs the finding names. Evals, tunings and repairs of the harness's own code SHALL belong to no goal.

#### Scenario: A discovery before the coverage is met
- **WHEN** a thread's goal waits for the goal `coverage` and its discovery writes a scenario
- **THEN** the scenario's cost belongs to `coverage`

#### Scenario: A thread that is still running
- **WHEN** a job of a thread toward `character-model` is recorded and the thread has no outcome yet
- **THEN** the job's cost belongs to `character-model`

#### Scenario: A tool for a goal
- **WHEN** the loop builds a tool for a finding about reviews of `character-model`
- **THEN** the cost of its plan, change and review belongs to `character-model`

## ADDED Requirements

### Requirement: Missing tools are built as a part of a goal
With self-repair on, and when no ability is due, the loop SHALL build what a finding of kind tooling debt asks for beside its threads, when the finding is of the last retro of its kind, its target is not reached and the runs it names worked for a goal that is approved and not met. The goal's own work SHALL go on meanwhile. The result SHALL be a pull request under the rules for proposals, which the loop does not merge, and at most one SHALL be open at a time.

#### Scenario: A finding about a running goal
- **WHEN** the last retro of reviews found that reviews of the goal's steps repeat an objection
- **THEN** the loop opens a pull request that names the goal, the finding and its target

#### Scenario: A finding about a goal that is met
- **WHEN** the runs that a finding names worked for a goal that is met
- **THEN** nothing is built for it

#### Scenario: A finding the code has solved
- **WHEN** the plan shows that the present code already does what the finding asks for
- **THEN** the finding is recorded as solved with the reason, and no change is written

### Requirement: Work after the merge decides whether a tool helped
Only runs or tasks that started after the tool's merge was taken in SHALL count toward the target of its finding. When they miss it, or when the pull request was closed without a merge, the loop SHALL try at most once more and tell the new plan what was tried and why it ended.

#### Scenario: A tool that did not help
- **WHEN** a tool is merged and enough later runs still miss the target
- **THEN** the loop starts a second try, and after that none

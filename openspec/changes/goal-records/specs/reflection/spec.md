## MODIFIED Requirements

### Requirement: A job's cost belongs to the goal it worked for
The goal of a job SHALL be the one its thread worked on. The job's record SHALL name it, or null for none; for a record stored before that, it SHALL be read from the thread's outcome. While that goal waits for its coverage goal, the thread's discovery and the abilities built for its coverage SHALL belong to the coverage goal. Evals, tunings and repairs of the harness's own code SHALL belong to no goal.

#### Scenario: A discovery before the coverage is met
- **WHEN** a thread's goal waits for the goal `coverage` and its discovery writes a scenario
- **THEN** the scenario's cost belongs to `coverage`

#### Scenario: A thread that is still running
- **WHEN** a job of a thread toward `character-model` is recorded and the thread has no outcome yet
- **THEN** the job's cost belongs to `character-model`

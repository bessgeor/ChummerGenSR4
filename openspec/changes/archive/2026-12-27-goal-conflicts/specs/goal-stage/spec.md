## ADDED Requirements

### Requirement: A step keeps the goals that were met
The check of a step SHALL measure its build for every other goal that is guarded and measured on the compiled library, and SHALL check its source and the thread's cases against the ways of every coverage goal that is guarded, before the tests run. What the step breaks SHALL go back to the developer with the goal and what breaks it: the type, the member and the use, or the items that no case reaches. A step that is given up for this SHALL name the met goals it broke in the thread's outcome.

#### Scenario: A step breaks a met goal
- **WHEN** a step's build uses a namespace that a met goal forbids
- **THEN** no test runs, the developer gets another round with the uses, and the step is accepted once they are gone

#### Scenario: A step adds a button
- **WHEN** the coverage goal was met and a step adds a button that no stored case reaches
- **THEN** the step goes back to its developer with the button's name

## MODIFIED Requirements

### Requirement: Each goal has a state
A goal SHALL be `proposed` until a person approved its measure, `waiting` while the goal it comes after is not guarded, `blocked` while a met goal stands in its way (see `workflow-loop`), `approved` when work on it may start, and `guarded` once a thread met it and merged every accepted step. A goal SHALL be guarded only as long as its file is the one that was met. The first thread that met it SHALL be recorded on the machine, and a record in the repository, `workflow/goals/met/<name>.json`, SHALL count the same. The loop SHALL name the state of every goal in the repository when it starts or resumes. Of several `approved` goals the one whose approval has the earliest date, and then the lowest pull request number, SHALL come first. A goal MAY come after any other goal. A thread that is to work toward a goal whose predecessor was not met SHALL be a setup error that names both, unless the predecessor is a coverage goal, for which the thread then covers (see `coverage-goal`). A block SHALL hold until the file of one of the two goals changes, the met one is no longer guarded, or a person deletes the machine's record of the block. A goal that comes after itself, or after one that does not exist, SHALL be a setup error.

#### Scenario: A goal waits
- **WHEN** `character-model` comes after `coverage` and no thread met `coverage`
- **THEN** the loop says that `coverage` is approved and `character-model` waits for it

#### Scenario: A guarded goal changes
- **WHEN** a person changes the file of a guarded goal
- **THEN** the goal is approved and not guarded, until a thread meets it again

#### Scenario: A goal waits for one that changes the source
- **WHEN** a thread is started for a goal that comes after `character-model`, which no thread met
- **THEN** the start is refused with the names of both goals

#### Scenario: A person decides on a blocked goal
- **WHEN** a goal is blocked by a met one and a person changes one of their files
- **THEN** the goal is no longer blocked

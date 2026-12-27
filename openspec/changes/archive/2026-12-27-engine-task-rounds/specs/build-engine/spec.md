## ADDED Requirements

### Requirement: The harness builds the engine's tasks
The command that the engine starts for a task SHALL hand the task to the running harness and wait for its answer. The harness SHALL build it with the develop, check and review phases of a goal's step, under the same prompts, rules and limits, and SHALL put the reviewed change, unstaged and byte for byte, into the folder the engine made for the task. The command SHALL report `ready` only for a change that passed the check and the review, and otherwise `blocked`, with the reason in the task's log.

#### Scenario: A task that passes
- **WHEN** the review approves a task's change
- **THEN** the change lies in the task's folder and the engine lands it

#### Scenario: A task that is given up
- **WHEN** a task runs out of rounds
- **THEN** the engine reports it as blocked, and the task's log holds the reason

### Requirement: Finished rounds of a task are not repeated
Each finished phase of a task SHALL be a checkpoint. A task that comes back on the same commit SHALL go on after its last finished phase. One that comes back on another commit SHALL go on with its work merged onto that commit, and be checked again; when the two clash it SHALL start over. A task that was given up SHALL start over.

#### Scenario: The harness stops during a review
- **WHEN** the harness is stopped while a task is reviewed, and builds the task again
- **THEN** only the review runs again

#### Scenario: Another task landed meanwhile
- **WHEN** the stopped task comes back on a newer commit that does not clash with its work
- **THEN** its work is checked and reviewed upon that commit, without another round of the developer

### Requirement: Waiting costs a task no try
A usage limit SHALL make the task wait in the harness and then run only the stopped job again. When the harness stops, cannot be reached or fails itself, the command SHALL leave the task waiting for an answer in the engine, which keeps its folder and counts no try. A failure of the harness itself SHALL be kept for the caller and not be reported as the task's.

#### Scenario: A restart of the harness
- **WHEN** the harness stops while a task is built, and a new one takes its place and answers the waiting task
- **THEN** the engine starts the task again in the same folder, on the same commit

#### Scenario: A failure of the harness
- **WHEN** building a task throws an error that is not the change's
- **THEN** the task waits, and the caller gets the error

### Requirement: Work ends with its command
When the engine or a person ends a task's command, the harness SHALL stop the work on it. A second command for the same task SHALL start only once the first one's work has ended.

#### Scenario: A stopped command
- **WHEN** the command of a task is killed and the engine starts another one
- **THEN** never do two jobs work on the task at once

### Requirement: A task changes only the files it names
A change of a file that a task of the engine does not name SHALL go back to the developer before the build and the review, with the files' names.

#### Scenario: A further file
- **WHEN** the developer also adds a file that lies outside the task's files and folders
- **THEN** the change goes back with that file named, and is not reviewed

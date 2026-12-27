## ADDED Requirements

### Requirement: Waves are built in order, each on a checked result
The harness SHALL build an approved plan of the engine wave by wave. It SHALL start a wave only once every check passed on what all tasks landed so far make together, and SHALL measure a wave's tasks against that result. When the last wave passed, the engine SHALL call the build complete, and the harness SHALL have one change with the code of all tasks and without the engine's records.

#### Scenario: Two waves
- **WHEN** the tasks of the first wave have landed
- **THEN** no task of the second wave starts before the first wave was checked and reviewed

### Requirement: The engine's review is the harness's verdict
The harness SHALL give the engine the result of its own checks as the review of a wave, for exactly the commit it checked. Without a verdict for that commit the review SHALL fail.

#### Scenario: A verdict for another commit
- **WHEN** the engine asks for the review of a commit that the harness did not check
- **THEN** the reviewer's command fails and the wave does not pass

### Requirement: A refused wave is repaired by the engine's own tasks
A refusal SHALL be laid to the tasks whose files it names, or to all tasks of the wave when it names none. The harness SHALL have the engine write the repair, build it like any task with the tests and cases of the tasks it repairs, and check the wave again. When the wave still fails after the plan's number of reviews, the build SHALL end with what fails.

#### Scenario: Tasks that fail only together
- **WHEN** two tasks landed and a test fails on their combined result without naming a file
- **THEN** one repair task may change the files of both, and the wave is checked again once it landed

#### Scenario: A wave that stays broken
- **WHEN** the last review that the plan allows refuses the wave
- **THEN** the build ends without a result, with the failure as its reason

### Requirement: A build goes on after a stop
Each step of a build SHALL be a checkpoint. A harness that starts again SHALL answer the tasks that waited for it and go on without repeating finished work. A task whose command was ended from outside SHALL start again with what it had done. A check that could not run to its end SHALL leave the build where it is.

#### Scenario: A killed command
- **WHEN** the programs of a task are killed while it is built
- **THEN** its folder is given up, the task starts again, and it lands

#### Scenario: A finished build
- **WHEN** a build that is over is started again
- **THEN** it gives the same result and runs nothing

### Requirement: A given-up task ends the build
A task that ran out of rounds SHALL end the build with the task's name and reason. Any other refusal of the engine SHALL be a setup error with the engine's words.

#### Scenario: A task without progress
- **WHEN** the harness gives a task up
- **THEN** the build has no result, and its reason names the task and the check it failed

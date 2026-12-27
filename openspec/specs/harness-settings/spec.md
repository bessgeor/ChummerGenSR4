# harness-settings Specification

## Purpose
Give the harness one committed file for the settings that are the same on every machine, which only a person changes. It starts with the numbers that say when a kind of model job looks back on its own runs.

## Requirements

### Requirement: The harness's settings are a committed file
`workflow/harness.yaml` SHALL hold the settings of the harness that are the same on every machine. A file that cannot be read, gives a key twice, lacks a required value or holds an unknown one SHALL be a setup error that names the file, and no default SHALL stand in for it.

#### Scenario: An unknown job kind
- **WHEN** the file gives retro numbers to a job kind the program does not know
- **THEN** reading it is a setup error that names the file

### Requirement: Each job kind has retro numbers
The settings SHALL say for every kind of model job after how many runs it looks back: counts that rise from one to the next, and a step for every retro after the last of them. A job kind SHALL take each number from its own entry, and the default for what that entry leaves out.

#### Scenario: A job kind with a step of its own
- **WHEN** the default is after 5, 10, 20 and 40 runs and then every 40, and the scenario entry gives only a step of 200
- **THEN** a scenario job looks back after 5, 10, 20 and 40 runs and then every 200, and a review job every 40

#### Scenario: Counts that do not rise
- **WHEN** the counts are 10 and then 5
- **THEN** reading the file is a setup error

### Requirement: The loop cannot change the settings
A repair, a proposal and an ability of the loop SHALL NOT change `workflow/harness.yaml`, the code that reads it or its test. Only a person changes them.

#### Scenario: An ability that edits the settings
- **WHEN** an ability of the loop changes `workflow/harness.yaml`
- **THEN** the change is outside its scope and is put back

### Requirement: Each kind of task has retro numbers
The settings SHALL say after how many ended tasks a kind of task looks back, in the same form as for a job kind: its own entry where there is one, and the default for what that leaves out. A kind of task that the program does not know SHALL be a setup error.

#### Scenario: Only the step is given
- **WHEN** the entry of `discovery` names only `thenEvery`
- **THEN** its first retros are due at the default's counts

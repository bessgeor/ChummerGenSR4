# reflection Specification

## Purpose
Every kind of model job looks back on its own runs and on what followed them, by numbers a person sets, so that what went wrong more than once is found without a person reading the logs.

## Requirements

### Requirement: Runs of a model job are counted for its retros
`npm run retro -- counts` SHALL say for every kind of model job how many runs of the harness's own work it has, how many count toward its next retro, and when that retro is due by the settings. It SHALL run no model and write nothing.

#### Scenario: Enough runs
- **WHEN** a job kind's first retro is after 5 runs and 5 of its runs count
- **THEN** the command says that a retro is due

### Requirement: A run counts once what follows from it has ended
A run SHALL count only when its thread concluded, or the work on the harness's own code it belongs to got an outcome that waits for nothing. A run whose work recorded no end SHALL count two days after it finished. Runs of evals, and runs that a usage limit or the machine ended, SHALL NOT count.

#### Scenario: A proposal that waits for a person
- **WHEN** a run belongs to a proposal whose pull request is still open
- **THEN** the run does not count, however old it is

#### Scenario: A thread that was cut off
- **WHEN** a thread stopped without its last document three days ago
- **THEN** its runs count

### Requirement: A job that changed starts its count again
A new version of a prompt in the code or a new model SHALL start the count of its job kind again. A tuning SHALL NOT.

#### Scenario: A tuned prompt
- **WHEN** a tuning goes live after 30 runs of a prompt version
- **THEN** the next run is the 31st that counts

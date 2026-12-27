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

### Requirement: The cost of model jobs is added up
`npm run retro -- costs` SHALL add up what the stored model jobs cost at API prices, by job kind, by block of work and by goal, of all time or of the last days it is asked for. It SHALL run no model, write nothing and ask nothing over the network.

#### Scenario: A fix with several jobs
- **WHEN** a repair and two reviews of one difference in one thread cost $1, $2 and $2
- **THEN** they are one block of the kind fix that cost $5

### Requirement: A missing cost is worked out from tokens
A cost that the provider reported SHALL be taken as it is. A job without one SHALL be priced by its tokens, its model and a price list, and the output SHALL say how much of the total was worked out. A job whose cost cannot be known SHALL be counted as such and SHALL NOT count as free.

#### Scenario: A job of the API
- **WHEN** a job of the API used a million tokens of plain input on a model that costs $4 for them
- **THEN** its cost is $4 and counts as worked out

#### Scenario: A model without a price
- **WHEN** the price list does not know a job's model
- **THEN** the sums leave the job out and the output says that its cost is not known

### Requirement: A job's cost belongs to the goal it worked for
The goal of a job SHALL be the one its thread worked on. While that goal waits for its coverage goal, the thread's discovery and the abilities built for its coverage SHALL belong to the coverage goal. Evals, tunings and repairs of the harness's own code SHALL belong to no goal.

#### Scenario: A discovery before the coverage is met
- **WHEN** a thread's goal waits for the goal `coverage` and its discovery writes a scenario
- **THEN** the scenario's cost belongs to `coverage`

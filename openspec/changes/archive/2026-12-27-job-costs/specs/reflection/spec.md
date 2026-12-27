# reflection Delta

## ADDED Requirements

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

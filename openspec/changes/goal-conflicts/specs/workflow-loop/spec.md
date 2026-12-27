## ADDED Requirements

### Requirement: A conflict between goals waits for a person
When the loop gives up on a goal and in each of the threads in a row that led to it a step was given up for breaking the same met goal, the loop SHALL record the goal as blocked by that one, on the machine and in its decision, and the decision SHALL say that a person has to decide. With `--goals` the loop SHALL go on with the next ready goal, and no loop SHALL take the blocked goal with `--goals` while the block holds.

#### Scenario: No way around a met goal
- **WHEN** three threads in a row each gave up a step because it broke the same met goal
- **THEN** the goal is blocked by it, the decision names both, and the next thread works toward another ready goal

#### Scenario: One step ran into it
- **WHEN** only one of the three threads gave up a step for that reason
- **THEN** the loop leaves the goal and does not block it

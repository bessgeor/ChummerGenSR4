## ADDED Requirements

### Requirement: Each goal has a project folder of its own
The harness SHALL work on a goal in a folder made from the default branch of origin, on a branch that neither the repository nor origin has, and SHALL keep that folder for as long as the goal is worked on.

#### Scenario: The harness starts again
- **WHEN** the folder of a goal has started
- **THEN** it is used as it is

#### Scenario: The start was interrupted
- **WHEN** the engine's records are not tied to a branch yet
- **THEN** the folder is made again

#### Scenario: The records are gone but work is there
- **WHEN** the folder has no records and its branch has commits that origin lacks
- **THEN** nothing is removed and the harness stops with the reason

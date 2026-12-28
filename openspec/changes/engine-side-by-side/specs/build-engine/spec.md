## ADDED Requirements

### Requirement: Tasks after the same task are built side by side
Tasks of one wave that change different files of the same earlier task SHALL be built at the same time, up to the build's limit. The harness SHALL reach this without changing a file of the engine, and SHALL still run every check on what the wave's tasks make together before the next wave starts.

#### Scenario: Two tasks go on with one
- **WHEN** two tasks of a wave each change another file of a task of an earlier wave
- **THEN** both are built side by side, and all checks run on the result of both

#### Scenario: Another copy of the engine's rule
- **WHEN** a project brings a copy of the engine's rules that is not the published one
- **THEN** the engine's own order stays

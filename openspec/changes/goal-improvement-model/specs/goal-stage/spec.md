## ADDED Requirements

### Requirement: A goal's file may name its engine
The file of a goal that changes the source SHALL be able to name `gsd-path` as the engine that plans and builds its steps. The checks of goal files SHALL refuse any other engine.

#### Scenario: A goal for GSD Path
- **WHEN** a goal's file holds `"engine": "gsd-path"`
- **THEN** the checks accept it and measure the goal like any other

#### Scenario: An unknown engine
- **WHEN** a goal's file names another engine
- **THEN** the checks fail and name the field

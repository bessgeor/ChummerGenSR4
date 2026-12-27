## ADDED Requirements

### Requirement: The app's tests keep their reach
For a pull request that changes the app or its tests, CI SHALL measure which methods of the app's library the C# tests of the app reach, on the commit the change is merged into and on the merged result. It SHALL fail when a method that was reached before is still there and reached no longer, and SHALL name every such method. A method that is gone SHALL count by the only new method with the same name and parameters, or else with the same class and name, and otherwise SHALL NOT be missed. A measure without a result SHALL fail.

#### Scenario: A test is emptied
- **WHEN** a pull request changes a test so that no test reaches `Gear.Load` any more, and `Gear.Load` is still there
- **THEN** the job fails and names `Gear.Load`

#### Scenario: Code moves
- **WHEN** a pull request moves a tested method to another class and a test reaches it there
- **THEN** the job passes

#### Scenario: Code is removed
- **WHEN** a pull request removes a tested method and its tests
- **THEN** the job passes

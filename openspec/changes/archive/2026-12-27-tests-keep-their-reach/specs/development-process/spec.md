## ADDED Requirements

### Requirement: The app's tests keep their share of its library
For a pull request that changes the app or its tests, CI SHALL measure which share of the code lines of the app's library the C# tests of the app run, on the commit the change is merged into and on the merged result. It SHALL fail when the second share is smaller, by however little, and SHALL print both. It SHALL name the methods that tests ran before, that are still there and that no test runs now, also when the share is kept; such a method alone SHALL NOT fail it. A method that is gone SHALL count by the only new method with the same name and parameters, or else with the same class and name. A measure without a result SHALL fail.

#### Scenario: A test is emptied
- **WHEN** a pull request changes a test so that no test runs `Gear.Load` any more, and nothing else
- **THEN** the job fails, prints both shares and names `Gear.Load`

#### Scenario: Other tests make up for it
- **WHEN** no test runs `Gear.Load` any more and new tests run as many other lines
- **THEN** the job passes and names `Gear.Load`

#### Scenario: Untested code is added
- **WHEN** a pull request adds code to the library that no test runs, and no test
- **THEN** the job fails

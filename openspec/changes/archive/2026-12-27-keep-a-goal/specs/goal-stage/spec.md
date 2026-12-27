## ADDED Requirements

### Requirement: A goal says what keeps it
Every sentence of a goal whose steps change the source SHALL say what keeps it true once the goal is met: the goal's measure, or quick tests, which use no model and no window. A goal with a sentence kept by quick tests SHALL say the percentage of methods they have to run and what a person agreed to leave out, and SHALL have a test project that needs no desktop. Reading a goal file without this SHALL be a setup error. Counted SHALL be the methods with code of their own in the goal's library, and those of the app whose class is no window or control and which name no type of Windows Forms.

#### Scenario: The character model
- **WHEN** the goal `character-model` is read
- **THEN** its measure keeps the sentences about the library and the model, and quick tests that run every counted method keep the app's behaviour

#### Scenario: A sentence that nothing keeps
- **WHEN** a sentence says what proves it and not what keeps it
- **THEN** reading the goal is a setup error, before a build

### Requirement: A goal is met only once it is kept
While quick tests run less than the goal asks for, the goal SHALL not be met. When the measure is met and that is all that is missing, the stage SHALL plan steps that lower the number of methods without a quick test, and such a step SHALL go back to its developer when it does not. No other step SHALL be refused for it. The planner SHALL see the methods that no quick test runs. The audit SHALL run only once the tests run enough, and SHALL ask whether they would notice when a later change breaks what matters. The thread's `goal.json` SHALL hold what the tests run.

#### Scenario: The last use is gone
- **WHEN** a step removes the last forbidden use and quick tests run half of the methods
- **THEN** the goal is not met, and the next step is planned to add tests

#### Scenario: A step without a test
- **WHEN** a step removes forbidden uses and adds a method that no quick test runs
- **THEN** the step is not refused for that

### Requirement: Later changes keep the quick tests
CI SHALL run the quick tests for every goal that has a record in `workflow/goals/met/` and is kept by them, whenever it measures the goal again. It SHALL fail when a test fails or when the tests run a smaller percentage than the goal asks for, and SHALL name the methods that no quick test runs.

#### Scenario: A test is removed
- **WHEN** a met goal asks for every method and a pull request removes the only quick test of one
- **THEN** the job fails and names the method

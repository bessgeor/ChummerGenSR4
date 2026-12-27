## ADDED Requirements

### Requirement: The app's tests stand apart from the harness's
Tests of the app's own code SHALL stand in projects under `tests/`. No project file under `parity/` SHALL reference or compile a file of the app's compiled folders or of `tests/`, and `ci/app-lines.mjs` SHALL fail for each one that does and SHALL name it. Continuous integration SHALL run the tests of both sides when the app's code changes, and so SHALL a step toward the goal `character-model`.

#### Scenario: A tool test that compiles a file of the app
- **WHEN** a project under `parity/tests/` includes `Chummer/TreeNodeView.cs`
- **THEN** the check fails and names the project's line and the file

#### Scenario: A change of the app's library
- **WHEN** a pull request changes a file of `Core/`
- **THEN** the tests in `tests/` and those in `parity/tests/` run

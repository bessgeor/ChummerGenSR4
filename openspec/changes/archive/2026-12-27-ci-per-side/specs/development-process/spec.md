## MODIFIED Requirements

### Requirement: Continuous integration runs what a change affects
The repository SHALL run GitHub Actions for every pull request and every push to `master`, in full on a schedule, and on request. A plan job SHALL decide from the changed files which of these run: the type check, the contract checks (drift and TypeScript round trip), the validation of specs and fixes, the workflow's test files, the tests of the parity tools, and the build of the app with its tests. A workflow test file SHALL run when a file it can reach changed. A change the planner cannot place SHALL run everything. A push to `master` SHALL be planned from the last commit on `master` whose run passed.

#### Scenario: Only the tests that reach a file
- **WHEN** a pull request changes one file under `workflow/src/`
- **THEN** the test files that reach it run
- **AND** the other test files do not

#### Scenario: Unknown file
- **WHEN** a pull request changes a file that belongs to no known area
- **THEN** every job and every test file runs

#### Scenario: Contract drift
- **WHEN** a commit changes a schema without regenerating `contracts/generated/`
- **THEN** the contracts job fails at the drift check

#### Scenario: Newer push
- **WHEN** a pull request gets a new push while its run is in progress
- **THEN** the older run is cancelled

### Requirement: The app's tests stand apart from the harness's
Tests of the app's own code SHALL stand in projects under `tests/`. No project file under `parity/` SHALL reference or compile a file of the app's compiled folders or of `tests/`, and `ci/app-lines.mjs` SHALL fail for each one that does and SHALL name it. Continuous integration SHALL run the app's tests and every other test that reads the app when the app's code changes. A step toward the goal `character-model` SHALL run the tests of both sides.

#### Scenario: A tool test that compiles a file of the app
- **WHEN** a project under `parity/tests/` includes `Chummer/TreeNodeView.cs`
- **THEN** the check fails and names the project's line and the file

#### Scenario: A change of the app's library
- **WHEN** a pull request changes a file of `Core/`
- **THEN** the tests in `tests/`, the parity tools' tests on the project and the workflow tests that read the app run

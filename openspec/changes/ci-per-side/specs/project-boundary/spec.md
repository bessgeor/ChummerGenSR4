## ADDED Requirements

### Requirement: CI checks each side with its own files
CI SHALL run the harness's checks (type check, contracts, specs, workflow tests and tests of the parity tools) in a checkout without the project's files, for the sample project in `workflow/tests/sample-project/`. It SHALL run the project's checks (the build of the app and its tests, the met goals, the record of the fixes, the line check and every test that reads the project) with the project in one folder and the harness, fetched at the commit that `HARNESS_COMMIT` names, in another, each without the other's files. A test that reads a file of the other side without saying so SHALL fail there and SHALL NOT be skipped.

#### Scenario: A harness test starts to read Chummer
- **WHEN** a workflow test reads a file of `Chummer/` that `CHECKOUT_READS` does not name for it
- **THEN** it runs among the harness's tests, where the file is missing, and fails

#### Scenario: A test that reads the goals
- **WHEN** a workflow test names `workflow/goals/` in `CHECKOUT_READS`
- **THEN** it runs among the project's tests and reads the goals of the project's folder

#### Scenario: The app changes
- **WHEN** a pull request changes only files of `Core/`
- **THEN** only checks of the project run, with the harness at the pinned commit

### Requirement: The sample project says what the project says
Every file of the sample project SHALL be equal to the project's file at the same path, and CI SHALL fail and name each file that is not.

#### Scenario: The adapter changes
- **WHEN** a pull request changes `workflow/adapter.json` and not its copy in the sample project
- **THEN** CI fails and names the copy

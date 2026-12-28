## ADDED Requirements

### Requirement: A project's CI follows the harness that runs
A project in a repository of its own MAY name the harness's repository and the commit its CI fetches in `workflow/harness-version.json`. When the harness that runs holds a newer published commit, the loop SHALL open a pull request that changes only this file, before it publishes anything else, and SHALL merge it once CI's `gate` passed. It SHALL NOT name a commit that is not on the harness's default branch, SHALL NOT go back to an older one, and SHALL go on publishing when the pull request is not merged.

#### Scenario: The loop repaired itself
- **WHEN** a repair was merged into the harness, the loop runs it and publishes next
- **THEN** the project's default branch names the commit of that repair before a new case is published

#### Scenario: The project fails with the newer harness
- **WHEN** CI fails for the pull request
- **THEN** the file stays as it was, the log says why, and the same pull request is looked at again the next time

#### Scenario: One repository for both
- **WHEN** the project lies in the harness's own repository, or names no harness
- **THEN** no such pull request is opened

### Requirement: A project of its own keeps the rule of the change origins
The check of the change origins SHALL look at a project's repository when it is given one, and SHALL ask for an origin of every commit whose first parent holds `ci/change-origin.mjs` or `workflow/harness-version.json`.

#### Scenario: The harness's files left the project
- **WHEN** a commit without `Change-Origin` follows one that holds only `workflow/harness-version.json`
- **THEN** the check names it and fails

## MODIFIED Requirements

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

#### Scenario: A project in a repository of its own
- **WHEN** the planner is given the project's checkout beside the harness's
- **THEN** it compares the project's commits and plans the project's jobs and the line check, and none of the harness's

#### Scenario: The harness alone
- **WHEN** the planner runs in a checkout of the harness that holds no project
- **THEN** it plans the harness's jobs and the line check, and no test that reads a project

### Requirement: The tests of a change read their own source tree
The checks of a repair, a proposal and an ability SHALL NOT take the project from the loop's `HARNESS_PROJECT`. They SHALL run for the project their source tree holds, or for its sample project when it holds none.

#### Scenario: A loop on another project
- **WHEN** the loop runs with the variable set and tests a repair
- **THEN** the tests take the repair's source tree as their project

#### Scenario: The harness in a repository of its own
- **WHEN** a repair's source tree has no `workflow/adapter.json`
- **THEN** its tests run for `workflow/tests/sample-project/` of that tree

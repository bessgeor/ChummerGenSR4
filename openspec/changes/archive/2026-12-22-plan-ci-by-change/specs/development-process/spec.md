## REMOVED Requirements

### Requirement: Continuous integration checks what needs no desktop
**Reason**: One job that always ran everything is replaced by jobs planned from the change.
**Migration**: See the requirements "Continuous integration runs what a change affects" and "One gate decides a merge". Open a pull request to run CI on a branch.

## ADDED Requirements

### Requirement: Continuous integration runs what a change affects
The repository SHALL run GitHub Actions for every pull request and every push to `master`, in full on a schedule, and on request. A plan job SHALL decide from the changed files which of these run: the type check, the contract checks (drift and TypeScript round trip), the validation of specs and fixes, the workflow's test files, and the .NET tests with a build of the app. A workflow test file SHALL run when a file it can reach changed. A change the planner cannot place SHALL run everything. A push to `master` SHALL be planned from the last commit on `master` whose run passed.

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

### Requirement: One gate decides a merge
The workflow SHALL end with a job named `gate` that runs whatever happened before it. It SHALL pass only when the plan succeeded, every planned job succeeded and every other job was skipped. A failed, cancelled or unexpectedly skipped job SHALL fail it. While a pull request has the label `skip-ci`, the plan SHALL be empty and the run SHALL carry a warning that nothing was tested.

#### Scenario: Planned job fails
- **WHEN** a planned job fails or is cancelled
- **THEN** `gate` fails and names the job

#### Scenario: Skipped by label
- **WHEN** a pull request has the label `skip-ci`
- **THEN** no check runs, `gate` passes and the run shows a warning
- **AND** the push to `master` after the merge plans the change again

### Requirement: Continuous integration has no secrets and no private machines
The workflow SHALL use only a read-only token, pin every action to a commit, and run only on machines hosted by GitHub.

#### Scenario: Pull request from a fork
- **WHEN** a fork's pull request runs CI
- **THEN** its code runs on a machine hosted by GitHub with a token that cannot write

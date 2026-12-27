## ADDED Requirements

### Requirement: Each change goes to the repository of its side
The loop SHALL publish its fixes, goal steps, tunings and discovered cases to the project's repository. It SHALL make its repairs, proposals and abilities from the default branch of the harness's repository, publish them there, and take the harness's newer program into the harness's checkout only. The records of that work SHALL stay with the output of the runs in the project's folder.

#### Scenario: Two repositories
- **WHEN** a loop works on a project in another folder, a discovery admits a case and a failure of the program is repaired
- **THEN** the project's repository gets the pull request of the case and the harness's the pull request of the repair, and neither gets the other's branch

#### Scenario: A repair is merged
- **WHEN** the repair of a loop on another project was merged
- **THEN** the harness's checkout holds it and the project's checkout stays at its commit

#### Scenario: A trial without the app in the harness's repository
- **WHEN** an ability is tried for a project in another folder
- **THEN** the app is built from the project's checked-out commit, and an uncommitted edit there is not part of it

### Requirement: The tests of a change read their own source tree
The checks of a repair, a proposal and an ability SHALL run without `HARNESS_PROJECT`.

#### Scenario: A loop on another project
- **WHEN** the loop runs with the variable set and tests a repair
- **THEN** the tests take the repair's source tree as their project

## REMOVED Requirements

### Requirement: The harness repairs itself only in its own project
**Reason**: Its changes of itself now go to its own repository.
**Migration**: None; `--self-repair` works for a project in another folder.

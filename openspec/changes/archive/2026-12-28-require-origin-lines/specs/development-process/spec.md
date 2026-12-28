## MODIFIED Requirements

### Requirement: Continuous integration checks the origin of changes
Every run for a pull request SHALL check the commits that neither its base branch nor the default branch has, and the proposals they add as they are at the pull request's head. It SHALL fail and name each commit and proposal whose origin is missing, given twice or neither of the two values. It SHALL check neither merge commits nor commits whose first parent does not hold the check. It SHALL treat the harness's own branches (`loop-…`) like any other.

#### Scenario: Commit without its origin
- **WHEN** a pull request holds a commit without the trailer, made on a commit that has the check
- **THEN** the job `origin` fails and names the commit
- **AND** `gate` fails

#### Scenario: Pull request from before the rule
- **WHEN** a pull request holds commits that were made before the check existed
- **THEN** the job `origin` passes

#### Scenario: Older harness
- **WHEN** a harness that does not know the rule pushes a commit without the trailer to its branch `loop-cases/…`
- **THEN** the job `origin` fails and names the commit

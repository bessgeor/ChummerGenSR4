## ADDED Requirements

### Requirement: Every change says who decided it
The `proposal.md` of a change SHALL hold one line `Origin: evolution` or `Origin: explicit` between its title and its first section, and every commit that is no merge SHALL carry the same choice in one trailer `Change-Origin`. `evolution` SHALL mean that the harness decided the change itself, and `explicit` that a person asked for it, also when an agent wrote it. The harness SHALL write the trailer in every commit it makes of its own fixes, goal steps, tunings, cases, goal records, repairs and abilities.

#### Scenario: A person's change
- **WHEN** a contributor proposes a change that a person asked for
- **THEN** its proposal says `Origin: explicit`
- **AND** its commits end with trailers, one of them `Change-Origin: explicit`

#### Scenario: The harness publishes cases it discovered
- **WHEN** the harness commits discovered cases for a pull request
- **THEN** the commit has the trailer `Change-Origin: evolution`

### Requirement: Continuous integration checks the origin of changes
Every run for a pull request SHALL check the commits that neither its base branch nor the default branch has, and the proposals they add as they are at the pull request's head. It SHALL fail and name each commit and proposal whose origin is missing, given twice or neither of the two values. It SHALL check neither merge commits nor commits whose first parent does not hold the check. On a branch of the harness (`loop-…`) a missing trailer or line SHALL be a warning, since a running harness can be older than this rule.

#### Scenario: Commit without its origin
- **WHEN** a pull request holds a commit without the trailer, made on a commit that has the check
- **THEN** the job `origin` fails and names the commit
- **AND** `gate` fails

#### Scenario: Pull request from before the rule
- **WHEN** a pull request holds commits that were made before the check existed
- **THEN** the job `origin` passes

#### Scenario: Older harness
- **WHEN** a harness that does not know the rule pushes a commit without the trailer to its branch `loop-cases/…`
- **THEN** the job `origin` passes with a warning that names the commit

## MODIFIED Requirements

### Requirement: One gate decides a merge
The workflow SHALL end with a job named `gate` that runs whatever happened before it. It SHALL pass only when the plan succeeded, every planned job succeeded and every other job was skipped. A failed, cancelled or unexpectedly skipped job SHALL fail it. While a pull request has the label `skip-ci`, the plan SHALL be empty and the run SHALL carry a warning that nothing was tested; the check of the changes' origin SHALL run nevertheless.

#### Scenario: Planned job fails
- **WHEN** a planned job fails or is cancelled
- **THEN** `gate` fails and names the job

#### Scenario: Skipped by label
- **WHEN** a pull request has the label `skip-ci`
- **THEN** nothing is tested, `gate` passes when every change and commit says its origin, and the run shows a warning
- **AND** the push to `master` after the merge plans the change again

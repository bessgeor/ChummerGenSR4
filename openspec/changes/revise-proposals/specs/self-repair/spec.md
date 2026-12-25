## ADDED Requirements

### Requirement: The loop revises its open proposals of abilities
While a proposal of an ability is open and its branch holds what the loop pushed, the loop SHALL revise it before its next thread, or while it waits, when CI's `gate` failed on it or a member of the repository wrote under it. The job SHALL get the ends of the failed jobs' logs and the comments it was not given before, marked as untrusted; what others wrote SHALL NOT reach it. A revision SHALL pass the rules, the review, the checks and the trial of an ability, SHALL keep every test case of the proposal with its assertions, and SHALL be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. At most three revisions SHALL start within a day, and at most four in a row for CI alone. A revision that changes nothing SHALL leave the proposal as it is; one that a job, the machine, git or GitHub ended SHALL be tried again within these limits, or only pushed when it was made already. A review and a comment count alike.

#### Scenario: A test that runs only in CI fails
- **WHEN** CI refuses the proposal for a failed window test
- **THEN** the next revision is told the test and its message, and CI runs again on the same pull request

#### Scenario: A test is taken away
- **WHEN** a revision removes the test that failed
- **THEN** it is refused before its review

#### Scenario: A person took over
- **WHEN** the branch holds a commit the loop did not make
- **THEN** the loop leaves the proposal alone

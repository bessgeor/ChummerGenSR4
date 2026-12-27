## ADDED Requirements

### Requirement: Each round of a change knows what is open
A job that goes on with a change of the program SHALL be told, in every round, what did not pass last, what an earlier round left open and no later one was shown to answer, what its open pull request asks for, how many lines the change has of those it may have, with its largest files, and for an ability its last trial. A size limit SHALL NOT be a reason to take away, rename or merge a test case.

#### Scenario: The rules refuse a round
- **WHEN** a revision answers a comment, and its second round breaks a rule
- **THEN** the third round is told the rule, the comment, and what the first round's trial left open

## MODIFIED Requirements

### Requirement: The loop revises its open proposals of abilities
While a proposal of an ability is open and its branch holds what the loop pushed, the loop SHALL revise it before its next thread, or while it waits, when CI's `gate` failed on it or a member of the repository wrote under it. The job SHALL get the ends of the failed jobs' logs and the comments it was not given before, marked as untrusted; what others wrote SHALL NOT reach it. It SHALL also get how the window tests of the proposal end on the loop's machine, run before it starts, unless a lane fails or it goes on from unpushed work. When a test fails only in CI and neither what was said nor the source shows why, the revision MAY first let that test report what tells the causes apart, asking for no less. It SHALL start from what the last revision of the same commit wrote and did not push, and be told why, with the comments that revision was given. A revision SHALL pass the rules, the review, the checks and the trial of an ability, SHALL keep every test case of the proposal with its assertions, and SHALL be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. At most four revisions in a row SHALL be pushed for CI alone and, while the subscription has little room, at most three SHALL start within a day. After three of the same commit that a job, the machine, git or GitHub ended within a day, none SHALL start until a day after the first, whatever room there is. A revision that changes nothing SHALL leave the proposal as it is; one that a job, the machine, git or GitHub ended SHALL be tried again within these limits, or only pushed when it was made already. A review and a comment count alike.

#### Scenario: A test that runs only in CI fails
- **WHEN** CI refuses the proposal for a failed window test
- **THEN** the next revision is told the test and its message, and CI runs again on the same pull request

#### Scenario: A test is taken away
- **WHEN** a revision removes the test that failed
- **THEN** it is refused before its review

#### Scenario: A person took over
- **WHEN** the branch holds a commit the loop did not make
- **THEN** the loop leaves the proposal alone

#### Scenario: A machine that fails
- **WHEN** the desktop lane ended three revisions of the same commit within a day
- **THEN** the next one waits, also with room in the subscription

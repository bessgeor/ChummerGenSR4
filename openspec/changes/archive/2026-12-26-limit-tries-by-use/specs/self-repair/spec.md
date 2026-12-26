## MODIFIED Requirements

### Requirement: The loop builds abilities it lacks
With `--self-repair` and `--pull-requests`, before the next thread and when the loop converged, the loop SHALL look at the last thread's coverage. While the coverage goal is unmet and items it counts are recorded as out of its cases' reach, it SHALL find one missing ability from that record and the source, write it with new tests, and publish it as a pull request from `loop-proposal/ability-<id>`, which it SHALL NOT merge. Its prompts SHALL name no missing ability. One try SHALL follow a thread, or the next at once when the loop has nothing else to do, with at most three within a week for the same items and, while the subscription has little room, three within a day. The subscription has little room while the highest of its weekly limits, as the Claude CLI reports them without a model call, is used by more than 60%, or cannot be read. After three planned tries that a job, the machine, git or GitHub ended within a day, none SHALL start until a day after the first, whatever room there is. A failure, a missing answer or an ability that only a person can explain SHALL be recorded with its reason and SHALL NOT end the loop's other work.

#### Scenario: An ability is missing
- **WHEN** a thread ends with controls that no action of a case can reach
- **THEN** one proposal with the ability is open, and the loop starts its next thread

#### Scenario: Nothing else to do
- **WHEN** the loop converged while its proposal is open
- **THEN** it waits, and after the merge starts a new loop with the merged program

#### Scenario: A closed proposal
- **WHEN** a member of the repository closes the proposal with a comment
- **THEN** the next try is told the comment

#### Scenario: A week with room
- **WHEN** three tries were made within a day and 60% or less of each weekly limit is used
- **THEN** the next try does not wait for the next day

#### Scenario: Unknown use
- **WHEN** the CLI is signed out or does not answer
- **THEN** the daily limits apply

### Requirement: The loop revises its open proposals of abilities
While a proposal of an ability is open and its branch holds what the loop pushed, the loop SHALL revise it before its next thread, or while it waits, when CI's `gate` failed on it or a member of the repository wrote under it. The job SHALL get the ends of the failed jobs' logs and the comments it was not given before, marked as untrusted; what others wrote SHALL NOT reach it. It SHALL also get how the window tests of the proposal end on the loop's machine, run before it starts, unless a lane fails or it goes on from unpushed work. It SHALL start from what the last revision of the same commit wrote and did not push, and be told why, with the comments that revision was given. A revision SHALL pass the rules, the review, the checks and the trial of an ability, SHALL keep every test case of the proposal with its assertions, and SHALL be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. At most four revisions in a row SHALL be pushed for CI alone and, while the subscription has little room, at most three SHALL start within a day. After three of the same commit that a job, the machine, git or GitHub ended within a day, none SHALL start until a day after the first, whatever room there is. A revision that changes nothing SHALL leave the proposal as it is; one that a job, the machine, git or GitHub ended SHALL be tried again within these limits, or only pushed when it was made already. A review and a comment count alike.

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

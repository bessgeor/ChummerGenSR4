## MODIFIED Requirements

### Requirement: An ability is shown in the real app
Before it is published, an ability SHALL be approved by a review job of another model, everything SHALL compile with it, its new tests SHALL pass with it and not without it, and the existing tests it adjusts SHALL pass. The changed capture tool SHALL then use it in a trial on both apps, on the desktop lanes the loop may use; no action SHALL be optional, every action SHALL succeed, the original app SHALL look different after it, and the same trial SHALL NOT pass with the unchanged tool. The window tests the change adds SHALL then run on such a lane; a test that fails SHALL send the change back at most twice within the six rounds, after which the pull request SHALL name the failed tests without their messages and CI settles them; tests that do not build or take too long SHALL always send it back. The reviewer SHALL see the trial and the window tests before they run. The changed tool and the window tests SHALL get no key and twenty minutes for each process, and SHALL NOT start while the loop or its lane is paused. The trial and the differences it shows between the apps SHALL be in the pull request.

#### Scenario: An ability that does nothing
- **WHEN** the original app looks the same before and after the ability was used
- **THEN** the change goes back to the developer, within six rounds

#### Scenario: A window test that fails here
- **WHEN** the trial passes and a window test of the change fails on the lane for the first or second time before the last round
- **THEN** the change goes back to the developer with the test and its message, and nothing is pushed

#### Scenario: A window test that keeps failing here
- **WHEN** a window test of the change fails on the lane for the third time
- **THEN** the change is proposed, and the pull request names the test

### Requirement: The loop revises its open proposals of abilities
While a proposal of an ability is open and its branch holds what the loop pushed, the loop SHALL revise it before its next thread, or while it waits, when CI's `gate` failed on it or a member of the repository wrote under it. The job SHALL get the ends of the failed jobs' logs and the comments it was not given before, marked as untrusted; what others wrote SHALL NOT reach it. It SHALL also get how the window tests of the proposal end on the loop's machine, run before it starts, unless a lane fails or it goes on from unpushed work. It SHALL start from what the last revision of the same commit wrote and did not push, and be told why, with the comments that revision was given. A revision SHALL pass the rules, the review, the checks and the trial of an ability, SHALL keep every test case of the proposal with its assertions, and SHALL be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. At most three revisions SHALL start within a day, and at most four in a row for CI alone. A revision that changes nothing SHALL leave the proposal as it is; one that a job, the machine, git or GitHub ended SHALL be tried again within these limits, or only pushed when it was made already. A review and a comment count alike.

#### Scenario: A test that runs only in CI fails
- **WHEN** CI refuses the proposal for a failed window test
- **THEN** the next revision is told the test and its message, and CI runs again on the same pull request

#### Scenario: A test is taken away
- **WHEN** a revision removes the test that failed
- **THEN** it is refused before its review

#### Scenario: A person took over
- **WHEN** the branch holds a commit the loop did not make
- **THEN** the loop leaves the proposal alone

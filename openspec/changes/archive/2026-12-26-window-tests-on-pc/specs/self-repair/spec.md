## MODIFIED Requirements

### Requirement: An ability is shown in the real app
Before it is published, an ability SHALL be approved by a review job of another model, everything SHALL compile with it, its new tests SHALL pass with it and not without it, and the existing tests it adjusts SHALL pass. The changed capture tool SHALL then use it in a trial on both apps, on the desktop lanes the loop may use; no action SHALL be optional, every action SHALL succeed, the original app SHALL look different after it, and the same trial SHALL NOT pass with the unchanged tool. The window tests the change adds SHALL then pass on such a lane. The reviewer SHALL see the trial and the window tests before they run. The changed tool and the window tests SHALL get no key and twenty minutes for each process, and SHALL NOT start while the loop or its lane is paused. The trial and the differences it shows between the apps SHALL be in the pull request.

#### Scenario: An ability that does nothing
- **WHEN** the original app looks the same before and after the ability was used
- **THEN** the change goes back to the developer, within six rounds

#### Scenario: A window test that fails here
- **WHEN** the trial passes and a window test of the change fails on the lane
- **THEN** the change goes back to the developer with the test and its message, and nothing is pushed

### Requirement: An ability has limits
Besides what a proposal may change, an ability SHALL change only the schemas and examples of the contracts, whose generated code the program makes, new tests on windows of their own that run on the lane and in CI, and existing tests other than the known differences, the self-repair's, the supervisor's and publishing's. No existing test case SHALL be removed, renamed, commented out, skipped, made conditional or left earlier, nor lose assertions or rows of data. A goal, an exclusion, CI, packages and `workflow/src/self/` SHALL stay out of reach. CI SHALL check this with the base branch's checker.

#### Scenario: A weaker test
- **WHEN** an ability removes an assertion of an existing test
- **THEN** it is refused before its review, and by CI

### Requirement: The loop revises its open proposals of abilities
While a proposal of an ability is open and its branch holds what the loop pushed, the loop SHALL revise it before its next thread, or while it waits, when CI's `gate` failed on it or a member of the repository wrote under it. The job SHALL get the ends of the failed jobs' logs and the comments it was not given before, marked as untrusted; what others wrote SHALL NOT reach it. It SHALL also get how the window tests of the proposal end on the loop's machine, run before it starts, unless a lane fails. A revision SHALL pass the rules, the review, the checks and the trial of an ability, SHALL keep every test case of the proposal with its assertions, and SHALL be pushed as a further commit of the same pull request, which the loop SHALL NOT merge. At most three revisions SHALL start within a day, and at most four in a row for CI alone. A revision that changes nothing SHALL leave the proposal as it is; one that a job, the machine, git or GitHub ended SHALL be tried again within these limits, or only pushed when it was made already. A review and a comment count alike.

#### Scenario: A test that runs only in CI fails
- **WHEN** CI refuses the proposal for a failed window test
- **THEN** the next revision is told the test and its message, and CI runs again on the same pull request

#### Scenario: A test is taken away
- **WHEN** a revision removes the test that failed
- **THEN** it is refused before its review

#### Scenario: A person took over
- **WHEN** the branch holds a commit the loop did not make
- **THEN** the loop leaves the proposal alone

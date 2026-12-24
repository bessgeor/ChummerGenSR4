## MODIFIED Requirements

### Requirement: The loop repairs its own code after a failure
With `--self-repair`, which goes with `--pull-requests` or `--resume`, `npm run loop` SHALL run the loop in a process of its own. When that process ends with status 2 or 3 or without memory, no person stopped it, its loop is still running or failed, and its loop is recorded with `--pull-requests`, it SHALL first merge the default branch when that brings a newer program, and else plan, write, review, check and publish a repair. After either it SHALL resume a running loop, or start one with the failed loop's options and the threads left of `--max-runs`, in a new process. In every other case, but for a proposal or an ability, it SHALL end with the loop's own exit status and say why.

#### Scenario: A repaired failure
- **WHEN** the loop stops on an error in `workflow/src/diagnosis/`
- **THEN** one pull request with the repair and its test is merged after CI, the checkout gets it, and the loop is resumed

#### Scenario: A failure that is not the code's
- **WHEN** the plan finds that the API credit is spent
- **THEN** no code is written, the reason is recorded in `out/self/repairs.json`, and the loop stays stopped

### Requirement: A cause in the code that judges becomes a proposal
When the cause of a failure lies in the code that judges the loop's work, the loop SHALL write the change with new tests, have it reviewed and checked as a repair, and open it as a pull request from `loop-proposal/<repair>` that says it is a proposal and gives the loop's own word on whether the check gets stricter, stays neutral or gets more forgiving. The loop SHALL NOT merge it: its merging SHALL refuse every branch other than its fixes', cases', tunings' and repairs'. The loop SHALL go on once in spite of the failure, and once for each other kind of failure, up to three. When a failure comes back while the proposal is open, it SHALL look at none, name the pull request, and wait until somebody merges or closes it, a newer program is on the default branch, a person stops it, or GitHub does not answer for twelve hours. It SHALL take the merged program in before its next thread, or at its next failure; a proposal closed without a merge SHALL count as a failure that was looked at.

#### Scenario: A bug in the screenshot tool
- **WHEN** the plan finds the cause in `parity/src/Parity.Capture/`
- **THEN** a proposal with the fix and a new test in `parity/tests/Parity.Tests/` is open, nothing is merged, and the loop goes on once

#### Scenario: An attempt to merge it
- **WHEN** any part of the loop asks to merge a pull request from `loop-proposal/`
- **THEN** it fails with a setup error and GitHub is not asked to merge

## ADDED Requirements

### Requirement: The loop builds abilities it lacks
With `--self-repair` and `--pull-requests`, before the next thread and when the loop converged, the loop SHALL look at the last thread's coverage. While the coverage goal is unmet and items it counts are recorded as out of its cases' reach, it SHALL find one missing ability from that record and the source, write it with new tests, and publish it as a pull request from `loop-proposal/ability-<id>`, which it SHALL NOT merge. Its prompts SHALL name no missing ability. One try SHALL follow a thread, or the next at once when the loop has nothing else to do, with at most three within a day and three within a week for the same items. A failure, a missing answer or an ability that only a person can explain SHALL be recorded with its reason and SHALL NOT end the loop's other work.

#### Scenario: An ability is missing
- **WHEN** a thread ends with controls that no action of a case can reach
- **THEN** one proposal with the ability is open, and the loop starts its next thread

#### Scenario: Nothing else to do
- **WHEN** the loop converged while its proposal is open
- **THEN** it waits, and after the merge starts a new loop with the merged program

#### Scenario: A closed proposal
- **WHEN** a member of the repository closes the proposal with a comment
- **THEN** the next try is told the comment

### Requirement: An ability is shown in the real app
Before it is published, an ability SHALL be approved by a review job of another model, everything SHALL compile with it, its new tests SHALL pass with it and not without it, and the existing tests it adjusts SHALL pass. The changed capture tool SHALL then use it in a trial on both apps, on the desktop lanes the loop may use; no action SHALL be optional, every action SHALL succeed, the original app SHALL look different after it, and the same trial SHALL NOT pass with the unchanged tool. The reviewer SHALL see the trial before it runs. The changed tool SHALL get no key and twenty minutes, and SHALL NOT start while the loop or its lane is paused. The trial and the differences it shows between the apps SHALL be in the pull request.

#### Scenario: An ability that does nothing
- **WHEN** the original app looks the same before and after the ability was used
- **THEN** the change goes back to the developer, within six rounds

### Requirement: An ability has limits
Besides what a proposal may change, an ability SHALL change only the schemas and examples of the contracts, whose generated code the program makes, new tests on windows of their own that run in CI, and existing tests other than the known differences, the self-repair's, the supervisor's and publishing's. No existing test case SHALL be removed, renamed, commented out, skipped, made conditional or left earlier, nor lose assertions or rows of data. A goal, an exclusion, CI, packages and `workflow/src/self/` SHALL stay out of reach. CI SHALL check this with the base branch's checker.

#### Scenario: A weaker test
- **WHEN** an ability removes an assertion of an existing test
- **THEN** it is refused before its review, and by CI

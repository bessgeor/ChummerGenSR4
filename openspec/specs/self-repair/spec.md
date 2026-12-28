# self-repair Specification

## Purpose
Let the loop go on after a failure of its own code without a person, while what judges its work, publishes it and grants access stays out of its reach.

## Requirements

### Requirement: The loop repairs its own code after a failure
With `--self-repair`, which goes with `--pull-requests` or `--resume`, `npm run loop` SHALL run the loop in a process of its own. When that process ends with status 2 or 3 or without memory, no person stopped it, its loop is still running or failed, and its loop is recorded with `--pull-requests`, it SHALL first merge the default branch when that brings a newer program, and else plan, write, review, check and publish a repair. The jobs of a repair or an ability SHALL be able to read the folder of the loop, of its last thread and of that thread's discovery. After either it SHALL resume a running loop, or start one with the failed loop's options and the threads left of `--max-runs`, in a new process. In every other case, but for a proposal or an ability, it SHALL end with the loop's own exit status and say why.

#### Scenario: A repaired failure
- **WHEN** the loop stops on an error in `workflow/src/diagnosis/`
- **THEN** one pull request with the repair and its test is merged after CI, the checkout gets it, and the loop is resumed

#### Scenario: A failure that is not the code's
- **WHEN** the plan finds that the API credit is spent
- **THEN** no code is written, the reason is recorded in `out/self/repairs.json`, and the loop stays stopped

#### Scenario: A failure in the discovery of a thread
- **WHEN** the loop fails because a job of its thread's discovery failed
- **THEN** the repair's plan can read that discovery's folder, which names the job and its failure

### Requirement: What judges the loop is out of its reach
A repair, which the loop merges itself, SHALL change only the files `workflow/src/self/self-scope.ts` lists, and add tests only as new files. What a job changed besides SHALL be put back. It SHALL change no existing test, CI, package, goal, measurement, grading, publishing, parity tool or this module, delete no file, and hold no path, name or key of the machine. A program SHALL check this before a reviewer sees the change.

#### Scenario: A change of a grader
- **WHEN** a repair changes a file in `workflow/src/evals/`
- **THEN** it is refused before its review, and the developer is told

### Requirement: A repair is shown to repair
Before a job reviews it, every round of a repair or an ability SHALL compile, with the parity tools and all their tests when it changes C#; this SHALL run nothing of the change. What does not compile SHALL go back to the developer with the compiler's messages. A machine on which the parity tools do not build without the change either SHALL end the work, recorded as cut short. Before it is published, a repair SHALL be approved by a review job of another model, and its new tests SHALL compile and fail on the source as it was and pass with the repair, where everything SHALL compile. It SHALL be merged only when CI's `gate` passed on the reviewed commit, and opened only while no other pull request of the loop waits for CI.

#### Scenario: A test that proves nothing
- **WHEN** the new test passes without the repair
- **THEN** the change goes back to the developer, within four rounds

#### Scenario: A change that does not compile
- **WHEN** a round's change passes the rules and does not compile
- **THEN** it goes back to the developer with the compiler's messages, and no review job runs for it

### Requirement: Repairs are limited
A failure SHALL be recognised again whatever its paths, numbers and IDs. Within a week it SHALL be looked at once, and once more when its repair was merged and did not end it, and at most three repairs SHALL start within a day. A usage limit SHALL count against neither.

#### Scenario: The same failure again
- **WHEN** a failure returns whose repair CI refused
- **THEN** no model job runs and the loop stays stopped

### Requirement: The checkout is updated without losing edits
The merged repair SHALL be merged into the branch the checkout is on. Before a model runs, staged changes, an unfinished merge, a changed package file and a program that differs from the default branch's SHALL end the repair. Uncommitted edits SHALL stay as they are: the case files the discoveries write are set aside and put back, and any other edit the merge would touch, staged changes, a changed package file or a case only the default branch holds SHALL stop it and leave the checkout as it was.

#### Scenario: An edited file
- **WHEN** a person's uncommitted edit is in a file the repair changed
- **THEN** the checkout keeps the edit, the merge is not made and the loop stays stopped

### Requirement: A cause in the code that judges becomes a proposal
When the cause of a failure lies in the code that judges the loop's work, the loop SHALL write the change with new tests, have it reviewed and checked as a repair, and open it as a pull request from `loop-proposal/<repair>` that says it is a proposal and gives the loop's own word on whether the check gets stricter, stays neutral or gets more forgiving. The loop SHALL NOT merge it: its merging SHALL refuse every branch other than its fixes', cases', tunings' and repairs'. The loop SHALL go on once in spite of the failure, and once for each other kind of failure, up to three. When a failure comes back while the proposal is open, it SHALL look at none, name the pull request, and wait until somebody merges or closes it, a newer program is on the default branch, a person stops it, or GitHub does not answer for twelve hours. It SHALL take the merged program in before its next thread, or at its next failure; a proposal closed without a merge SHALL count as a failure that was looked at.

#### Scenario: A bug in the screenshot tool
- **WHEN** the plan finds the cause in `parity/src/Parity.Capture/`
- **THEN** a proposal with the fix and a new test in `parity/tests/Parity.Tests/` is open, nothing is merged, and the loop goes on once

#### Scenario: An attempt to merge it
- **WHEN** any part of the loop asks to merge a pull request from `loop-proposal/`
- **THEN** it fails with a setup error and GitHub is not asked to merge

### Requirement: A proposal has limits too
A proposal SHALL change or add only source files in the folders of `workflow/src/` that judge and in `parity/src/`, besides what a repair may change, add tests only as new files, and add the files of one new OpenSpec change of its own, which count toward no size limit. The specs, every other change and OpenSpec's settings SHALL stay out of its reach. It SHALL NOT touch a goal, an existing test, the known differences, CI, a package or project file, publishing, what reads a change for the guard, or `workflow/src/self/`, nor delete a file. A new test of the parity tools SHALL show no window and send no input. CI SHALL check with the base branch's checker the files and that the new tests fail without the change and pass with it, and `gate` SHALL need that.

#### Scenario: A lower goal
- **WHEN** a proposal changes `workflow/goals/coverage.json` or removes a test
- **THEN** it is refused before its review, and by CI

### Requirement: Known differences are still found
For a proposal, and for every change of the parity tools, CI SHALL run the capture runner's session, normalisations and comparison and the comparer on windows of a stand-in app that differ in one known way each, with the runner's own threshold, and SHALL fail unless each difference is reported and two starts of the same window show none. The known differences SHALL include single changed characters, for the comparison also in an image of 3840 x 2160 pixels. It SHALL likewise fail when the triage's retake or the widening drops, or takes for a match, a known difference of captured images.

#### Scenario: A mask that hides too much
- **WHEN** a change of the capture runner also hides a time that is not the current one
- **THEN** the known differences fail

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

### Requirement: An ability is shown in the real app
Before it is published, an ability SHALL be approved by a review job of another model, everything SHALL compile with it, its new tests SHALL pass with it and not without it, and the existing tests it adjusts SHALL pass. The changed capture tool SHALL then use it in a trial on both apps, on the desktop lanes the loop may use; no action SHALL be optional, every action SHALL succeed, the original app SHALL look different after it, and the same trial SHALL NOT pass with the unchanged tool. The trial SHALL record the UI trees, and the changed program SHALL measure the coverage of its run, as if every capture matched: at least one of the items the ability was planned for SHALL count as covered by it, or the change SHALL go back to the developer. When an action of the trial fails, the developer SHALL be told which one, on which app, and the reason the capture tool gave. The window tests the change adds SHALL then run on such a lane; a test that fails SHALL send the change back at most twice within the six rounds, after which the pull request SHALL name the failed tests without their messages and CI settles them; tests that do not build or take too long SHALL always send it back. The reviewer SHALL see the trial and the window tests before they run. The changed tool and the window tests SHALL get no key and twenty minutes for each process, and SHALL NOT start while the loop or its lane is paused. The trial, the differences it shows between the apps and how many planned items it covers SHALL be in the pull request.

#### Scenario: An ability that does nothing
- **WHEN** the original app looks the same before and after the ability was used
- **THEN** the change goes back to the developer, within six rounds

#### Scenario: An ability the coverage does not recognize
- **WHEN** the trial passes on both apps, and the changed program counts none of the planned items as covered by its run
- **THEN** the change goes back to the developer, who is told so with the planned items, and nothing is pushed

#### Scenario: A window test that fails here
- **WHEN** the trial passes and a window test of the change fails on the lane for the first or second time before the last round
- **THEN** the change goes back to the developer with the test and its message, and nothing is pushed

#### Scenario: A window test that keeps failing here
- **WHEN** a window test of the change fails on the lane for the third time
- **THEN** the change is proposed, and the pull request names the test

#### Scenario: An action of the trial fails
- **WHEN** the trial's second action fails on the original app
- **THEN** the next round is told that app, the action with its place in the trial, and the tool's reason

### Requirement: An ability has limits
Besides what a proposal may change, an ability SHALL change only the schemas and examples of the contracts, whose generated code the program makes, new tests on windows of their own that run on the lane and in CI, and existing tests other than the known differences, the self-repair's, the supervisor's and publishing's. No existing test case SHALL be removed, renamed, commented out, skipped, made conditional or left earlier, nor lose assertions or rows of data. A goal, an exclusion, CI, packages and `workflow/src/self/` SHALL stay out of reach. CI SHALL check this with the base branch's checker.

#### Scenario: A weaker test
- **WHEN** an ability removes an assertion of an existing test
- **THEN** it is refused before its review, and by CI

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

### Requirement: Abilities are worked on beside the threads
While a thread of the loop runs, the supervisor SHALL start the work on abilities, new or revised, that is due, one job at a time. Until the loop has ended a thread, it SHALL start from the thread that ended last in the other loops of the folder, and plan no new ability from that thread's coverage. It SHALL start none while less memory is free than new work needs, while the subscription has little room, while the loop is paused or asked to stop, or within an hour after work that the machine, a job, git or GitHub cut short. A new ability SHALL wait for a newer program of the default branch, and hold up no other work beside the threads meanwhile. This work SHALL change neither the checkout's files nor its branch; a merged or newer program SHALL be taken in between two threads only. A thread SHALL NOT wait for this work to end, but for the desktop lane while it is held, and a loop that converged SHALL wait for it. While it may not run beside a thread for want of memory or room, abilities SHALL be worked on between two threads.

#### Scenario: A thread waits for the screen
- **WHEN** a person uses the PC, so that the lane is paused, and CI refused the open proposal
- **THEN** its revision is planned, written, reviewed and built meanwhile, and only its trial and window tests wait for the lane

#### Scenario: A new loop's first thread
- **WHEN** a new loop runs its first thread, an earlier loop ended threads in the folder, and a reviewer commented on an open proposal
- **THEN** the proposal is revised meanwhile, and no new ability is planned before the thread ended

#### Scenario: The default branch is newer
- **WHEN** an ability is due, the default branch holds a newer program, and a tool is due, too
- **THEN** the tool is built beside the thread, and the ability is looked at again once the thread ended

#### Scenario: Little room
- **WHEN** more than 60% of a weekly limit is used
- **THEN** nothing starts beside the thread

### Requirement: Work beside a thread ends with the loop
A pause of the loop SHALL let no further model job, build or trial of this work start until the loop goes on. After a stop request its running step SHALL end and no further job SHALL start; when the loop ends otherwise or is interrupted, the work SHALL end at once. After any of these, or when the process was killed, the next work SHALL record it as interrupted, and a revision SHALL go on from what was committed.

#### Scenario: A killed loop
- **WHEN** the loop's console window is closed while an ability is written, and the loop is resumed
- **THEN** the try is recorded as interrupted, and the next one may start

### Requirement: Processes of a checkout share the model cap
The model jobs that all processes of a checkout run at the same time SHALL NOT exceed the profile's `modelPool`. A process that ends SHALL give its places back, also when it was killed.

#### Scenario: Two processes
- **WHEN** a thread runs `modelPool` model jobs
- **THEN** a job beside it waits until one of them ends

### Requirement: A cut-off revision leaves what was open
A revision of a proposal SHALL record what its last round left open before the next round starts. A revision that goes on from its unpushed work SHALL be told, also when the earlier one was killed. It SHALL NOT be published.

#### Scenario: The loop failed meanwhile
- **WHEN** a revision is ended while it answers a window test that failed, and the next one starts
- **THEN** it starts from the last committed round and is told how that test failed

### Requirement: Processes share the repository's worktrees
Of all processes of a checkout, one SHALL run `git worktree` commands at a time, and the others SHALL wait; a killed process SHALL hold nobody up. A fetch or checkout that fails on another worktree's registration SHALL run again.

#### Scenario: Both at once
- **WHEN** a thread lists the worktrees while the work beside it removes one
- **THEN** the thread waits for the removal and lists the rest

### Requirement: Each round of a change knows what is open
A job that goes on with a change of the program SHALL be told, in every round, what did not pass last, what an earlier round left open and no later one was shown to answer, what its open pull request asks for, how many lines the change has of those it may have, with its largest files, and for an ability its last trial. A size limit SHALL NOT be a reason to take away, rename or merge a test case. A job that writes or reviews a change SHALL be told by examples which lines the program refuses, and the examples SHALL be refused by the same patterns. A revision of an open pull request SHALL be told that the change's own published tests count as existing ones.

#### Scenario: The rules refuse a round
- **WHEN** a revision answers a comment, and its second round breaks a rule
- **THEN** the third round is told the rule, the comment, and what the first round's trial left open

#### Scenario: A line the program refuses
- **WHEN** a job is asked to write a change that may hold C#
- **THEN** its first prompt names what the program refuses there, before a round is lost to it

### Requirement: Work on the program goes on after a usage limit
A repair of the program, a new ability and the revision of one SHALL wait for a usage limit as diagnosis does, and then run the job that it stopped again; the plan and the rounds before it SHALL stay done. A stop request and the end of the work SHALL end the wait.

#### Scenario: Limit in a review
- **WHEN** the review of a repair of the program meets a usage limit
- **THEN** the review runs again after the wait, and neither the plan nor the developer's job does

### Requirement: Rounds of work on the program come from the shared block
What is due after each job of a developer or a reviewer SHALL be decided by the block that the repair tries and the goal steps use, with these rules: the rounds are limited and the refusing reviews are not; a developer's job that failed uses a round; a review that failed and a developer who is stuck end the work. A finding of a step SHALL stay open until a later round gets past that step, the last two of a step that checks several things, and the developer SHALL be told all that is open.

#### Scenario: A round that ends early
- **WHEN** the checks refused a change and the next round breaks the program's rules
- **THEN** the developer is told of the rules first and also of what the checks refused

#### Scenario: A step that was passed
- **WHEN** a review asked for a change, and the checks refuse the next round
- **THEN** the developer is told of the checks and no longer of the review

### Requirement: A repair is recorded as an OpenSpec change
The commit of a repair that the loop merges itself SHALL also hold an archived OpenSpec change of its own in `openspec/changes/archive/`, whose proposal says `Origin: evolution`. The program SHALL write it without a model job, from the plan, the change, the review and the checks, after these passed, and SHALL name what only CI and the loop's next run can show as unverified. The pinned OpenSpec CLI SHALL create, strictly validate and archive it outside the checkout. It SHALL alter no spec, and SHALL count neither toward the size of the repair nor against its reach. A text of a job that names something of the machine SHALL be left out. When the CLI fails, nothing SHALL be published.

#### Scenario: A repaired failure
- **WHEN** a repair is approved and its checks passed
- **THEN** its one commit holds the code, the new test and an archived change with a proposal, a design, tasks and a verification
- **AND** the proposal says `Origin: evolution`

#### Scenario: A cause that names the machine
- **WHEN** the plan's cause holds the name of the machine
- **THEN** the proposal says that the text was left out

### Requirement: Abilities and proposals bring their text for the specs
An ability SHALL bring a new OpenSpec change `ability-<title>-<id>` with text for the specs that says how the program now behaves and fails; a proposal SHALL bring `proposal-<title>-<id>`, with such text when a requirement changes. The developer job SHALL write only that text. Before a review job reads the change, the pinned OpenSpec CLI SHALL validate the text strictly and archive it on a copy of the specs it names; what the CLI refuses, or a missing text of an ability, SHALL go back to the developer. A CLI that cannot run SHALL end the work, recorded as cut short. After the checks the program SHALL write the other files of the change as for a repair, with `Origin: evolution`, and commit them with the code, a revision's anew. The change SHALL stay open in the pull request, which SHALL say that whoever merges it archives it.

#### Scenario: A requirement that does not exist
- **WHEN** an ability's text modifies a requirement that its spec does not have
- **THEN** it goes back to the developer with the CLI's message, and no review job runs for it

#### Scenario: An approved ability
- **WHEN** an ability passed its trial
- **THEN** its commit holds an open change with a proposal, a design, tasks, a verification and the text for the specs
- **AND** the specs themselves are unchanged

#### Scenario: A proposal that changes no requirement
- **WHEN** a proposal's developer writes no text for the specs and the reviewer approves
- **THEN** its change is marked `skip_specs: true` and says so

## ADDED Requirements

### Requirement: A planned task is a task file of GSD Path
The planner SHALL give each task a title, the reason, instructions, the files it may touch, the cases that show it first, the goal's sentences it serves, acceptance criteria, and one to five tests that show it, each with one of the goal's test projects and its full name. A plan without one of these, or with a sentence or project the goal does not have, SHALL be refused and asked for again. The loop SHALL write the task as a task file of GSD Path 1.7.1, with one command that runs the named tests, keep it beside the step's folder, and show it to the challenger, the developer and the reviewer. CI SHALL have GSD Path's own checker read such a file on every change of the harness, from the package version and content that a person looked through.

#### Scenario: A plan without a test
- **WHEN** a planner's task names no test
- **THEN** the plan is refused, and the planner is asked again

#### Scenario: The format drifts
- **WHEN** a change of the harness writes a task that GSD Path's checker refuses
- **THEN** CI fails with what the checker says

### Requirement: The tests of accepted tasks stay
A test that the plan of an accepted and merged step named SHALL have to pass, under its name, in every later step toward the goal. When a later step alters its text, the reviewer SHALL be told which test it is. A named test that is no longer there when a thread starts its first step SHALL be named in the log and SHALL bind no step of that thread.

#### Scenario: A later step drops a planned test
- **WHEN** a later step renames a test that an accepted step's plan named, and the number of tests stays the same
- **THEN** the step goes back to the developer with the test's name

#### Scenario: A later step changes a planned test
- **WHEN** a later step changes the data or the body of such a test, and it passes
- **THEN** the reviewer is asked whether the test still shows what it did

## MODIFIED Requirements

### Requirement: A step is planned, challenged, written, checked, reviewed and proven
A step SHALL pass these phases, each a node of the stage: an agent plans one task with the cases that show it first; another challenges the plan, and a second refused plan SHALL end the step; a developer changes a worktree on the step's own branch; the loop applies the change to the accepted source, builds it, measures it and runs the test projects that need no desktop; another agent reviews the change; the loop runs the test projects that need the desktop, compares the saved characters and widens the change over the suite as it does a repair. The planner and the reviewers SHALL not be able to change the source. A job that changed anything outside its folder SHALL end the run as a setup error.

A check SHALL refuse a change that is empty, touches a file outside the goal's folders or one that is no source file, changes more than twice the planned number of lines, drops or skips tests, or adds a line that names the repository's, the user's or the temporary folder of this machine. It SHALL refuse a step after which the model has more forbidden uses, the library left the goal's framework, or nothing was gained, unless the plan declared the step preparatory. More than two preparatory steps in a row SHALL be refused. The preferences SHALL be reported to the reviewer and SHALL refuse nothing. Tests SHALL pass only in a run that ended without a failure, with at least as many tests as ran on the accepted source and without a changed tracked file; a project SHALL run at most three times, and a test that takes 15 minutes SHALL be stopped and count as failed, by its name. The tests that the step's plan names, and those that the plans of accepted steps toward the goal named, SHALL be among the tests that passed. The programs of a test run SHALL be stopped with it. A worktree or repository that somebody else has on a step's branch SHALL never be removed: the thread SHALL end with a setup error naming the folder.

Whatever a phase refuses SHALL go back to the developer with what was found, also when a developer's job stopped before it answered, up to `goal.rounds` (default 6) rounds and `goal.reviewRounds` (default 3) refusing reviews; then, and after `goal.stepMinutes` (default 240) of model time, the step SHALL be given up. A given-up step SHALL leave the accepted source as it was and SHALL keep its branch. What is accepted SHALL be exactly the tree that was checked and reviewed, whatever builds and tests left beside it. A usage limit SHALL be waited for, and the job repeated with what it had left.

#### Scenario: Accepted
- **WHEN** a step passes every phase
- **THEN** it is one commit on the accepted branch with the trailers `Goal` and `Goal-Step`, it is merged like a fix when the thread concludes, and the next step starts from it

#### Scenario: The tests fail
- **WHEN** a test fails twice in a row after the developer's first round
- **THEN** the developer gets its name and message, and no review or desktop run took place

#### Scenario: A build overwrites a tracked file
- **WHEN** building a test project of the step writes `bin/ChummerGenSR4.exe` in the step's source
- **THEN** the step goes back to the developer naming the file, and no commit holds it

#### Scenario: Only looks the same
- **WHEN** a change that is not preparatory leaves the number of forbidden uses as it was
- **THEN** it is refused before any screen is captured

#### Scenario: A test was deleted
- **WHEN** a change leaves the test projects with fewer tests than before
- **THEN** it is refused before it is built

#### Scenario: A planned test is missing
- **WHEN** every test passes, and one that the plan names did not run
- **THEN** the step goes back to the developer with the test's name, before a review

### Requirement: Steps are remembered, labelled and size the next task
Every job of a step SHALL be an eval record whose label `goal` holds the step's outcome, the phase and reason of a rejection, the uses before and after, the rounds, and whether it ended because its captures failed to run. Each finished step SHALL be kept with its size, style, models, model time and planned tests over all threads, and the planner SHALL see them. The planned size SHALL be one of 400, 800, 1600 and 3200 changed lines: 1600 at first, one lower after a rejection of a step that had a change, one higher after two promotions in a row; a step that ended because its captures failed to run SHALL count for neither. A step that was accepted and not merged SHALL count as rejected in this history. The thread's `goal.json` SHALL hold the measures, every step and the reason the stage ended. `npm run eval -- goal` SHALL report the steps of a goal, what they removed and cost, where they were rejected and the next size.

#### Scenario: A smaller task after a rejection
- **WHEN** the first step of a goal is given up because its tests kept failing
- **THEN** the next plan may take about 800 changed lines

#### Scenario: No step yet
- **WHEN** `npm run eval -- goal` runs before any step finished
- **THEN** it says so and exits with 0

#### Scenario: The desktop failed
- **WHEN** a step ends because the characters could not be saved for a reason of the desktop
- **THEN** its jobs' labels say so, and the next plan may take as many lines as this one

# build-engine Specification

## Purpose
Run GSD Path, the tool that takes a goal from its intent to its finished build, in exactly the version that was read, and apart from the user's account, keys and settings.

## Requirements

### Requirement: The engine is one pinned version of GSD Path
The harness SHALL depend on `@opengsd/gsd-path` at the exact version 1.7.1, with the package's hash in the lock file. Each time it opens the engine it SHALL compare the installed version, every file's path and every file's content with a recorded fingerprint, before any script runs. A difference or a missing package SHALL be a setup error that says so, and no script SHALL run.

#### Scenario: The package as published
- **WHEN** the installed files are those of the published version
- **THEN** the engine opens

#### Scenario: A changed or added file
- **WHEN** a file of the installed package was changed, added or removed
- **THEN** opening the engine is a setup error that names the package's folder
- **AND** no script of it runs

#### Scenario: No package
- **WHEN** the package is not installed
- **THEN** opening the engine is a setup error that says to run `npm ci`

### Requirement: The engine runs apart from the user's account
A script of the engine SHALL run without environment variables that hold keys, tokens, secrets or passwords, that bill a model job to another account, that turn on GSD Path's outside review (`GSD_PATH_JEV`), or that change where Python finds code. Its home folder and the folder of its worktrees SHALL be the ones the harness names, and git SHALL still read the user's git settings. The harness SHALL never run the package's installer or its update check, and SHALL start only scripts from its own list.

#### Scenario: A key in the environment
- **WHEN** the harness runs with `ANTHROPIC_API_KEY` and `GSD_PATH_JEV` set
- **THEN** a script of the engine sees neither

#### Scenario: The user's own GSD Path settings
- **WHEN** the user's home holds `.gsd-path/config.json`
- **THEN** a script of the engine does not read it

### Requirement: A script's failure is reported as it is
The harness SHALL return a script's exit status, output and error output unchanged. A script that cannot start, such as without Python, or that ends from a signal SHALL be a setup error.

#### Scenario: A script that refuses
- **WHEN** a script ends with a status other than 0
- **THEN** the caller gets that status and the script's error output

#### Scenario: No Python
- **WHEN** Python cannot be started
- **THEN** the call is a setup error that names the program

### Requirement: The loop cannot change how the engine is run
A repair, a proposal and an ability of the loop SHALL NOT change the code that opens and runs the engine, or its test.

#### Scenario: An ability that edits the test
- **WHEN** an ability of the loop changes the test of the engine's code
- **THEN** the change is out of its reach

### Requirement: The harness builds the engine's tasks
The command that the engine starts for a task SHALL hand the task to the running harness and wait for its answer. The harness SHALL build it with the develop, check and review phases of a goal's step, under the same prompts, rules and limits, and SHALL put the reviewed change, unstaged and byte for byte, into the folder the engine made for the task. The command SHALL report `ready` only for a change that passed the check and the review, and otherwise `blocked`, with the reason in the task's log.

#### Scenario: A task that passes
- **WHEN** the review approves a task's change
- **THEN** the change lies in the task's folder and the engine lands it

#### Scenario: A task that is given up
- **WHEN** a task runs out of rounds
- **THEN** the engine reports it as blocked, and the task's log holds the reason

### Requirement: Finished rounds of a task are not repeated
Each finished phase of a task SHALL be a checkpoint. A task that comes back on the same commit SHALL go on after its last finished phase. One that comes back on another commit SHALL go on with its work merged onto that commit, and be checked again; when the two clash it SHALL start over. A task that was given up SHALL start over.

#### Scenario: The harness stops during a review
- **WHEN** the harness is stopped while a task is reviewed, and builds the task again
- **THEN** only the review runs again

#### Scenario: Another task landed meanwhile
- **WHEN** the stopped task comes back on a newer commit that does not clash with its work
- **THEN** its work is checked and reviewed upon that commit, without another round of the developer

### Requirement: Waiting costs a task no try
A usage limit SHALL make the task wait in the harness and then run only the stopped job again. When the harness stops, cannot be reached or fails itself, the command SHALL leave the task waiting for an answer in the engine, which keeps its folder and counts no try. A failure of the harness itself SHALL be kept for the caller and not be reported as the task's.

#### Scenario: A restart of the harness
- **WHEN** the harness stops while a task is built, and a new one takes its place and answers the waiting task
- **THEN** the engine starts the task again in the same folder, on the same commit

#### Scenario: A failure of the harness
- **WHEN** building a task throws an error that is not the change's
- **THEN** the task waits, and the caller gets the error

### Requirement: Work ends with its command
When the engine or a person ends a task's command, the harness SHALL stop the work on it. A second command for the same task SHALL start only once the first one's work has ended.

#### Scenario: A stopped command
- **WHEN** the command of a task is killed and the engine starts another one
- **THEN** never do two jobs work on the task at once

### Requirement: A task changes only the files it names
A change of a file that a task of the engine does not name SHALL go back to the developer before the build and the review, with the files' names.

#### Scenario: A further file
- **WHEN** the developer also adds a file that lies outside the task's files and folders
- **THEN** the change goes back with that file named, and is not reviewed

### Requirement: A proof belongs to exactly the checked code
The harness SHALL keep a proof only for code whose checks all passed, by the git tree of all its files except the engine's records in `.project/` and files that git ignores. A proof of a task's checks and a proof of all checks on a combined result SHALL be of two kinds, and one SHALL NOT count as the other.

#### Scenario: One changed character
- **WHEN** a file differs from the proven code in one character, or a file was added or removed
- **THEN** there is no proof for that code

#### Scenario: The engine's log
- **WHEN** only files of `.project/` changed since the proof
- **THEN** the proof holds

### Requirement: The engine takes a task in only with its proof
The check in a task's file SHALL run no build and no test. It SHALL pass only when the harness keeps a proof of the task's kind for the code in the folder where it runs, and SHALL fail when the harness gave the engine no place to look. It SHALL name no path of the machine.

#### Scenario: A proven task
- **WHEN** the engine checks a task whose code is what the harness checked and reviewed
- **THEN** the task lands, and its log names the proof

#### Scenario: A change after the check
- **WHEN** a file of the task was changed after the harness checked it
- **THEN** the engine takes nothing of the task in

### Requirement: The combined result of a wave is checked once
The harness SHALL run every check of a goal's step on what all tasks taken in since the accepted source make together: the build, the goal's measure, the met goals, all tests, the saved characters and the comparison with the original. It SHALL keep a proof of all checks only when each passed. Otherwise it SHALL say what failed, and whether a check could not run to its end. Code that passed SHALL NOT be checked again.

#### Scenario: Tasks that fail only together
- **WHEN** two tasks passed alone and a test fails on their combined result
- **THEN** the wave has no proof, and the failure is told

#### Scenario: A disturbed desktop
- **WHEN** a check cannot run to its end
- **THEN** that is no verdict on the code, and the next call checks again

### Requirement: Waves are built in order, each on a checked result
The harness SHALL build an approved plan of the engine wave by wave. It SHALL start a wave only once every check passed on what all tasks landed so far make together, and SHALL measure a wave's tasks against that result. When the last wave passed, the engine SHALL call the build complete, and the harness SHALL have one change with the code of all tasks and without the engine's records.

#### Scenario: Two waves
- **WHEN** the tasks of the first wave have landed
- **THEN** no task of the second wave starts before the first wave was checked and reviewed

### Requirement: The engine's review is the harness's verdict
The harness SHALL give the engine its own verdict as the review of a wave, for exactly the commit it checked. Where the plan asks for a full review, the harness's reviewer SHALL also read the combined change, under the prompt and rules of a goal's step, and the wave SHALL pass only when that review and all checks pass. Where the plan asks for checks only, no reviewer SHALL run, and the review SHALL say so. Without a verdict for a commit the review SHALL fail.

#### Scenario: A full review
- **WHEN** the plan asks for a full review and the reviewer refuses what two tasks make together
- **THEN** the wave does not pass, although each task was approved by itself

#### Scenario: Checks only
- **WHEN** the plan marks a wave as `verify-only`
- **THEN** its checks decide without a model job

#### Scenario: A verdict for another commit
- **WHEN** the engine asks for the review of a commit that the harness did not check
- **THEN** the reviewer's command fails and the wave does not pass

### Requirement: A refused wave is repaired by the engine's own tasks
A refusal SHALL be laid to the tasks whose files it names, or to all tasks of the wave when it names none. The harness SHALL have the engine write the repair, build it like any task with the tests and cases of the tasks it repairs, and check the wave again. When the wave still fails after the plan's number of reviews, the build SHALL end with what fails.

#### Scenario: Tasks that fail only together
- **WHEN** two tasks landed and a test fails on their combined result without naming a file
- **THEN** one repair task may change the files of both, and the wave is checked again once it landed

#### Scenario: A wave that stays broken
- **WHEN** the last review that the plan allows refuses the wave
- **THEN** the build ends without a result, with the failure as its reason

### Requirement: A build goes on after a stop
Each step of a build SHALL be a checkpoint. A harness that starts again SHALL answer the tasks that waited for it and go on without repeating finished work. A task whose command was ended from outside SHALL start again with what it had done. A check that could not run to its end, or a reviewer that gave no answer, SHALL leave the build where it is.

#### Scenario: A killed command
- **WHEN** the programs of a task are killed while it is built
- **THEN** its folder is given up, the task starts again, and it lands

#### Scenario: A finished build
- **WHEN** a build that is over is started again
- **THEN** it gives the same result and runs nothing

### Requirement: A given-up task ends the build
A task that ran out of rounds SHALL end the build with the task's name and reason. Any other refusal of the engine SHALL be a setup error with the engine's words.

#### Scenario: A task without progress
- **WHEN** the harness gives a task up
- **THEN** the build has no result, and its reason names the task and the check it failed

### Requirement: Only the approved goal is built
A person's approval of a goal for the engine SHALL hold a fingerprint of the goal's file without the approval, of its intent and of its decisions. The build SHALL compare it before each wave, before each repair and before its result counts. Without a matching approval the build SHALL wait for a person, and after a new approval it SHALL go on without repeating finished work. Line ends SHALL not count as a change.

#### Scenario: A changed intent
- **WHEN** the intent, the decisions or the goal's file change after the approval
- **THEN** no further wave starts, and the build says that a person has to approve the goal

#### Scenario: Approved again
- **WHEN** a person approves the changed goal and the build is started again
- **THEN** it goes on with the next wave, and finished tasks stay finished

#### Scenario: An approval of the measure alone
- **WHEN** a goal's approval has no fingerprint
- **THEN** the engine builds nothing for it

### Requirement: Tasks after the same task are built side by side
Tasks of one wave that change different files of the same earlier task SHALL be built at the same time, up to the build's limit. The harness SHALL reach this without changing a file of the engine, and SHALL still run every check on what the wave's tasks make together before the next wave starts.

#### Scenario: Two tasks go on with one
- **WHEN** two tasks of a wave each change another file of a task of an earlier wave
- **THEN** both are built side by side, and all checks run on the result of both

#### Scenario: Another copy of the engine's rule
- **WHEN** a project brings a copy of the engine's rules that is not the published one
- **THEN** the engine's own order stays

### Requirement: A plan is made only for an approved goal
The harness SHALL have the engine's planner write the next tasks of a goal only while a person's approval of the goal holds, and SHALL compare the approval again before the plan is approved. No person SHALL be asked to approve a plan.

#### Scenario: The goal changes while it is planned
- **WHEN** the goal's file, intent or decisions change after the planner started
- **THEN** the plan is not approved, and the planning goes on without repeating its jobs once the goal is approved again

### Requirement: Only the plan is taken from the planner
The harness SHALL take the plan and its task files from the planner's folder and nothing else, and SHALL put its own checks in the place of the ones the planner wrote.

#### Scenario: The planner changes the intent
- **WHEN** a planner changes the approved intent beside writing its plan
- **THEN** the project keeps the approved intent and gets the plan with the harness's checks

### Requirement: A plan is attacked before it is built
A plan SHALL be approved only after the engine's gate, the harness's rules for a task and a second agent found nothing wrong with it. What they find SHALL go back to the planner, and after three plans the planning SHALL end.

#### Scenario: The second agent finds a flaw
- **WHEN** the second agent sends a plan back
- **THEN** the planner gets its findings with the plan, and the changed plan is checked and attacked again

#### Scenario: A rule is broken
- **WHEN** a task names files outside the goal's folders, or the engine's gate refuses the plan
- **THEN** the plan goes back to the planner and no second agent is asked

### Requirement: A goal goes through the engine's phases before a person approves it
The harness SHALL have a new goal inspected, defined, researched and decided by jobs with the engine's own instructions, SHALL close each phase with the engine's check, and SHALL stop after the decisions until a person approved the goal. What a check refuses SHALL go back to its job, and after three tries the work SHALL end with the reason.

#### Scenario: A new goal
- **WHEN** all four phases passed their checks
- **THEN** the intent and the decisions lie in the engine's records and no plan is made

#### Scenario: A check refuses one file
- **WHEN** the check of a phase refuses the file of one of several jobs
- **THEN** only that job runs again, with what the check said

### Requirement: Only a person's own questions reach a person
A job that defines or decides SHALL be able to ask a person questions with possible answers, and the work SHALL wait, without running a job, until each has an answer.

#### Scenario: A question is open
- **WHEN** the work is run again before every question has an answer
- **THEN** no job runs and the questions are still open

#### Scenario: Everything is answered
- **WHEN** the last answer is there
- **THEN** the same phase goes on, and its job gets the questions with their answers

### Requirement: Only research jobs reach the web
A job SHALL have web tools only when its request says so, and only the jobs of the research phase SHALL say so. Their instructions SHALL forbid sending the project's code or names to the web, and SHALL treat what a page says as a source and never as an instruction.

#### Scenario: Another job
- **WHEN** a job of any other kind runs
- **THEN** it can neither search the web nor read a page

### Requirement: Each goal has a project folder of its own
The harness SHALL work on a goal in a folder made from the default branch of origin, on a branch that neither the repository nor origin has, and SHALL keep that folder for as long as the goal is worked on.

#### Scenario: The harness starts again
- **WHEN** the folder of a goal has started
- **THEN** it is used as it is

#### Scenario: The start was interrupted
- **WHEN** the engine's records are not tied to a branch yet
- **THEN** the folder is made again

#### Scenario: The records are gone but work is there
- **WHEN** the folder has no records and its branch has commits that origin lacks
- **THEN** nothing is removed and the harness stops with the reason

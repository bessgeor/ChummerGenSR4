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

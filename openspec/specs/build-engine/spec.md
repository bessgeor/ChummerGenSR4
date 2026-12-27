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

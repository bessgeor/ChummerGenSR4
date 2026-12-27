## ADDED Requirements

### Requirement: The project's folder can be another than the harness's
The project's root SHALL be the folder that the environment variable `HARNESS_PROJECT` names, and the harness's root when it names none. Every command SHALL take it from there and SHALL read the adapter from `workflow/adapter.json` in it. A value that is no full path or names no folder, and a folder without a readable adapter, SHALL end the command with status 3 and a message that names it, before any work.

#### Scenario: No variable
- **WHEN** a command starts without the variable
- **THEN** it works on the repository it lies in

#### Scenario: Another folder
- **WHEN** `npm run retro -- counts` starts with the variable naming a project that has an adapter and no records
- **THEN** it looks for the records under that project's `out/` and says that there are none

#### Scenario: No adapter
- **WHEN** the variable names a folder without `workflow/adapter.json`
- **THEN** the command exits with 3 and names the missing file

### Requirement: The harness repairs itself only in its own project
Until its changes of itself have a repository of their own, the loop SHALL refuse `--self-repair` with a setup error when the project lies in another folder than the harness.

#### Scenario: Self-repair on another project
- **WHEN** a loop with `--self-repair` starts for a project in another folder
- **THEN** it exits with 3 before any run, and nothing is published

### Requirement: The loop cannot change how the project is chosen
A repair, a proposal and an ability of the loop SHALL NOT change the code that names the project's root or its test.

#### Scenario: A repair that edits the choice
- **WHEN** a repair changes `workflow/src/project-root.ts`
- **THEN** the change is outside its scope and is put back

# project-boundary Specification

## Purpose
Say which files belong to the harness and which to the project it works on, so that the harness can work on a repository other than its own.

## Requirements

### Requirement: The harness and the project have a root each
The workflow SHALL know two folders: the project's root, which holds the app, its cases and goals and the output of the runs, and the harness's root, which holds the harness's own files. The harness's root SHALL be the folder the running program lies in, whatever the project's root is, and no option or setting SHALL change it.

#### Scenario: One folder for both
- **WHEN** the workflow runs in the repository it lies in
- **THEN** both roots are that repository's folder

#### Scenario: Another project
- **WHEN** the workflow's paths are made for a project in another folder
- **THEN** the output of the runs lies in the project's folder and the harness's root is still the program's own

### Requirement: The loop cannot change where the harness's root is
A repair, a proposal and an ability of the loop SHALL NOT change the code that names the harness's root or its test.

#### Scenario: An ability that edits the root
- **WHEN** an ability changes `workflow/src/harness-root.ts`
- **THEN** the change is outside its scope and is put back

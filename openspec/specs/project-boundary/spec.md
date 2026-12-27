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

### Requirement: Every tracked file is on one side
`ci/ownership.json` SHALL put every tracked file of the repository on the harness's side or on the project's, by its folder or by its own path; the longest entry that covers a file SHALL decide. CI SHALL fail for each file on neither side or on both, and for an entry that covers no file or repeats what a larger folder says, and SHALL name it.

#### Scenario: A new file in a known folder
- **WHEN** a change adds `workflow/src/new.ts`
- **THEN** it is the harness's without a new entry

#### Scenario: A new folder
- **WHEN** a change adds `workflow/new/file.ts` and no entry covers it
- **THEN** CI fails and names the file

#### Scenario: A spec of the app
- **WHEN** the side of `openspec/specs/core-library/spec.md` is asked
- **THEN** it is the project's, though `openspec/specs/` is the harness's

### Requirement: The harness's tools come from its own folder
The workflow SHALL take the parity tools, the script that builds the project's app, the OpenSpec command line and the source that a retro reads from the harness's root. The build script SHALL build the app of the project it is given, check that project's canonical executable, and by default write into that project's `out/`. A tool that is missing there SHALL be a setup error; the project's folder SHALL NOT be searched for it.

#### Scenario: A project in another folder
- **WHEN** an attempt at a fix is built for a project in another folder
- **THEN** the harness's own script runs, with that project's folder and the attempt's source

#### Scenario: A project without the app
- **WHEN** the build script is given a folder that holds no `Chummer/Chummer.csproj`
- **THEN** it exits with 3 and names the missing file

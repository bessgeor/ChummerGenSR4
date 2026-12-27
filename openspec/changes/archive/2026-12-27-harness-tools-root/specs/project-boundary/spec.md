## ADDED Requirements

### Requirement: The harness's tools come from its own folder
The workflow SHALL take the parity tools, the script that builds the project's app, the OpenSpec command line and the source that a retro reads from the harness's root. The build script SHALL build the app of the project it is given, check that project's canonical executable, and by default write into that project's `out/`. A tool that is missing there SHALL be a setup error; the project's folder SHALL NOT be searched for it.

#### Scenario: A project in another folder
- **WHEN** an attempt at a fix is built for a project in another folder
- **THEN** the harness's own script runs, with that project's folder and the attempt's source

#### Scenario: A project without the app
- **WHEN** the build script is given a folder that holds no `Chummer/Chummer.csproj`
- **THEN** it exits with 3 and names the missing file

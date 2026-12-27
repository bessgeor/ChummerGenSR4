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

### Requirement: The loop cannot change how the project is chosen
A repair, a proposal and an ability of the loop SHALL NOT change the code that names the project's root or its test.

#### Scenario: A repair that edits the choice
- **WHEN** a repair changes `workflow/src/project-root.ts`
- **THEN** the change is outside its scope and is put back

### Requirement: Each change goes to the repository of its side
The loop SHALL publish its fixes, goal steps, tunings and discovered cases to the project's repository. It SHALL make its repairs, proposals and abilities from the default branch of the harness's repository, publish them there, and take the harness's newer program into the harness's checkout only. The records of that work SHALL stay with the output of the runs in the project's folder.

#### Scenario: Two repositories
- **WHEN** a loop works on a project in another folder, a discovery admits a case and a failure of the program is repaired
- **THEN** the project's repository gets the pull request of the case and the harness's the pull request of the repair, and neither gets the other's branch

#### Scenario: A repair is merged
- **WHEN** the repair of a loop on another project was merged
- **THEN** the harness's checkout holds it and the project's checkout stays at its commit

#### Scenario: A trial without the app in the harness's repository
- **WHEN** an ability is tried for a project in another folder
- **THEN** the app is built from the project's checked-out commit, and an uncommitted edit there is not part of it

### Requirement: The tests of a change read their own source tree
The checks of a repair, a proposal and an ability SHALL NOT take the project from the loop's `HARNESS_PROJECT`. They SHALL run for the project their source tree holds, or for its sample project when it holds none.

#### Scenario: A loop on another project
- **WHEN** the loop runs with the variable set and tests a repair
- **THEN** the tests take the repair's source tree as their project

#### Scenario: The harness in a repository of its own
- **WHEN** a repair's source tree has no `workflow/adapter.json`
- **THEN** its tests run for `workflow/tests/sample-project/` of that tree

### Requirement: CI checks each side with its own files
CI SHALL run the harness's checks (type check, contracts, specs, workflow tests and tests of the parity tools) in a checkout without the project's files, for the sample project in `workflow/tests/sample-project/`. It SHALL run the project's checks (the build of the app and its tests, the met goals, the record of the fixes, the line check and every test that reads the project) with the project in one folder and the harness, fetched at the commit that `HARNESS_COMMIT` names, in another, each without the other's files. A test that reads a file of the other side without saying so SHALL fail there and SHALL NOT be skipped.

#### Scenario: A harness test starts to read Chummer
- **WHEN** a workflow test reads a file of `Chummer/` that `CHECKOUT_READS` does not name for it
- **THEN** it runs among the harness's tests, where the file is missing, and fails

#### Scenario: A test that reads the goals
- **WHEN** a workflow test names `workflow/goals/` in `CHECKOUT_READS`
- **THEN** it runs among the project's tests and reads the goals of the project's folder

#### Scenario: The app changes
- **WHEN** a pull request changes only files of `Core/`
- **THEN** only checks of the project run, with the harness at the pinned commit

#### Scenario: A project in a repository of its own
- **WHEN** the planner is given the project's checkout beside the harness's
- **THEN** it compares the project's commits and plans the project's jobs and the line check, and none of the harness's

#### Scenario: The harness alone
- **WHEN** the planner runs in a checkout of the harness that holds no project
- **THEN** it plans the harness's jobs and the line check, and no test that reads a project

### Requirement: The sample project says what the project says
Every file of the sample project SHALL be equal to the project's file at the same path, and CI SHALL fail and name each file that is not.

#### Scenario: The adapter changes
- **WHEN** a pull request changes `workflow/adapter.json` and not its copy in the sample project
- **THEN** CI fails and names the copy

### Requirement: A project's CI follows the harness that runs
A project in a repository of its own MAY name the harness's repository and the commit its CI fetches in `workflow/harness-version.json`. When the harness that runs holds a newer published commit, the loop SHALL open a pull request that changes only this file, before it publishes anything else, and SHALL merge it once CI's `gate` passed. It SHALL NOT name a commit that is not on the harness's default branch, SHALL NOT go back to an older one, and SHALL go on publishing when the pull request is not merged.

#### Scenario: The loop repaired itself
- **WHEN** a repair was merged into the harness, the loop runs it and publishes next
- **THEN** the project's default branch names the commit of that repair before a new case is published

#### Scenario: The project fails with the newer harness
- **WHEN** CI fails for the pull request
- **THEN** the file stays as it was, the log says why, and the same pull request is looked at again the next time

#### Scenario: One repository for both
- **WHEN** the project lies in the harness's own repository, or names no harness
- **THEN** no such pull request is opened

### Requirement: A project of its own keeps the rule of the change origins
The check of the change origins SHALL look at a project's repository when it is given one, and SHALL ask for an origin of every commit whose first parent holds `ci/change-origin.mjs` or `workflow/harness-version.json`.

#### Scenario: The harness's files left the project
- **WHEN** a commit without `Change-Origin` follows one that holds only `workflow/harness-version.json`
- **THEN** the check names it and fails

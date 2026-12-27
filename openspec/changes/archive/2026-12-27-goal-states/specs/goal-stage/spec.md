## ADDED Requirements

### Requirement: Each goal has a state
A goal SHALL be `proposed` until a person approved its measure, `waiting` while the goal it comes after is not guarded, `approved` when work on it may start, and `guarded` once a thread met it and merged every accepted step. A goal SHALL be guarded only as long as its file is the one that was met. The first thread that met it SHALL be recorded on the machine, and a record in the repository, `workflow/goals/met/<name>.json`, SHALL count the same. The loop SHALL name the state of every goal in the repository when it starts or resumes. A goal that comes after itself, or after one that does not exist, SHALL be a setup error.

#### Scenario: A goal waits
- **WHEN** `character-model` comes after `coverage` and no thread met `coverage`
- **THEN** the loop says that `coverage` is approved and `character-model` waits for it

#### Scenario: A guarded goal changes
- **WHEN** a person changes the file of a guarded goal
- **THEN** the goal is approved and not guarded, until a thread meets it again

## MODIFIED Requirements

### Requirement: A goal is a file that says how the compiled code shows it
Every goal SHALL be a file `workflow/goals/<name>.json` of one shape: the goal in sentences, each with what proves it; the goal it comes after; its measure, which names the tool that computes it and the tool's settings; the way a step is taken, discovering a case or developing a change; notes; and the date and pull request in which a person approved the measure. A goal without an approval is only proposed: a thread toward it, or toward a goal that comes after it, SHALL be a setup error before anything runs. `--goal <name>` SHALL read a goal whose steps develop changes. Its measure SHALL hold the library and root type of the model, the namespaces it may not use, and the target framework; the file SHALL also hold what must pass besides the measure (the comparison with the released app and the app's test projects), the preferences for code (file length, line width, whole types) and the folders a step may change. A goal that does not exist, breaks its schema or names itself otherwise SHALL be a setup error before anything runs. The thread SHALL keep the goal as it was at its start; a kept goal of a shape that the program no longer reads SHALL be taken as the file has it now. `--goal` SHALL be refused with `--only`, `--no-diagnosis`, `--no-repair`, `--no-widening` and `--unattended`. No goal's folders SHALL contain the goal files, the measuring tool, the test cases or `bin/`.

#### Scenario: The character model
- **WHEN** a thread starts with `--goal character-model`
- **THEN** its goal asks for a .NET Standard `Core/` and a `Chummer.Character` whose dependencies hold no XML code, and prefers files of at most 600 lines, lines of at most 100 characters and no partial types

#### Scenario: A goal without a proof
- **WHEN** a goal file has a sentence without what proves it
- **THEN** reading it is a setup error, before a build

#### Scenario: An unknown goal
- **WHEN** `npm start -- --goal nothing` runs
- **THEN** it exits with 3 naming the file it looked for, before a build

#### Scenario: A proposed goal
- **WHEN** a thread starts with `--goal` and the file names no approval
- **THEN** it exits with 3 and says that a person has to approve the measure

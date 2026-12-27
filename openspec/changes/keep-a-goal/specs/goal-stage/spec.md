## ADDED Requirements

### Requirement: A goal says what keeps each of its sentences
Every sentence of a goal SHALL say what keeps it true once the goal is met. For a goal whose steps change the source that SHALL be its measure, which CI takes of every later build, or the earlier goal it comes after; for a coverage goal it SHALL be its declared ways. A sentence without it, or one kept by an earlier goal where the file names none, SHALL be a setup error before a build.

#### Scenario: The character model
- **WHEN** the goal `character-model` is read
- **THEN** its measure keeps the sentences about the library and the model, and the coverage goal it comes after keeps what shows that the app behaves as before

#### Scenario: A sentence that nothing keeps
- **WHEN** a sentence says what proves it and not what keeps it
- **THEN** reading the goal is a setup error

## MODIFIED Requirements

### Requirement: A met goal is kept by every later change
CI SHALL check every goal that has a record in `workflow/goals/met/`, whenever the app, the parity tools, a stored case, a goal file or a record changes. For a goal measured on the compiled library it SHALL measure the built app, SHALL fail when the measure shows a forbidden use or another target framework, and SHALL name the goal and the uses. For a coverage goal it SHALL check the declared ways. It SHALL also fail when a record's goal file changed since the goal was met, or does not exist; a pull request that deletes the record SHALL end the guard. A check that could not run SHALL fail. A person can run the same check with `node --import tsx workflow/src/goal/check-guarded.ts <project folder> <folder of the built app>`.

#### Scenario: Forbidden code comes back
- **WHEN** `character-model` was met and a pull request adds one use of `System.Xml` to a type the model reaches
- **THEN** the job fails and names the type, the member and the use

#### Scenario: A goal is eased
- **WHEN** a pull request changes the file of a met goal and leaves its record
- **THEN** the job fails and names the record to delete

#### Scenario: No goal was met
- **WHEN** the repository holds no record
- **THEN** nothing is measured and the job does what it did before

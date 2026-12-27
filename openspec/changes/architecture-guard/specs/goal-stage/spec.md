## ADDED Requirements

### Requirement: A met goal is kept by every later change
CI SHALL measure the built app for every goal that has a record in `workflow/goals/met/` and is measured on the compiled library, whenever the app, the parity tools, a goal file or a record changes. It SHALL fail when the measure shows a forbidden use or another target framework, and SHALL name the goal and the uses. It SHALL also fail when a record's goal file changed since the goal was met, or does not exist; a pull request that deletes the record SHALL end the guard. A check that could not run SHALL fail. A person can run the same check with `node --import tsx workflow/src/goal/check-guarded.ts <project folder> <folder of the built app>`.

#### Scenario: Forbidden code comes back
- **WHEN** `character-model` was met and a pull request adds one use of `System.Xml` to a type the model reaches
- **THEN** the job fails and names the type, the member and the use

#### Scenario: A goal is eased
- **WHEN** a pull request changes the file of a met goal and leaves its record
- **THEN** the job fails and names the record to delete

#### Scenario: No goal was met
- **WHEN** the repository holds no record
- **THEN** nothing is measured and the job does what it did before

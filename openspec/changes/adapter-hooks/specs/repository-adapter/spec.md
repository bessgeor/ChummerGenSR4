## ADDED Requirements

### Requirement: The adapter holds the app's forms, its language call and its save proof
The adapter SHALL hold the form a character file opens in for each mode, the receiver and the method the app's code reads a language string with, and the scenario that proves a changed app saves every character file as the original does. Discovery, the interaction inventory and the save proof SHALL take them from it. The scenario's actions SHALL be case file actions, one of them SHALL save the file and open it again, and the last SHALL be a capture; any other scenario SHALL be a setup error.

#### Scenario: The values of this repository
- **WHEN** the workflow starts in this repository
- **THEN** a build mode file opens in `frmCreate` and a career mode file in `frmCareer`, a language string is read with `LanguageManager.Instance.GetString` or `GetString`, and the save proof is the scenario `goal-saves`

#### Scenario: A save proof that does not save
- **WHEN** the adapter's save proof has no action that saves the file and opens it again
- **THEN** reading the adapter is a setup error

### Requirement: Code that only this app needs has its own folder
Code of the workflow that only this app needs and that no value of the adapter can state SHALL lie in `workflow/src/app/`. The reader of a character file's facts SHALL lie there, and the loop SHALL be able to repair it as before.

#### Scenario: A repair of the facts reader
- **WHEN** a repair of the loop changes `workflow/src/app/character-facts.ts`
- **THEN** the change is within its scope

## MODIFIED Requirements

### Requirement: Prompts take what they say about the app from the adapter
The adapter SHALL hold what prompts say about the app: its name, the name people call it by, what kind of program it is, one sentence on the app and its source folders, what the folders it is run with hold, and what the facts of a character file are, each as one line of text. Every prompt that names the app or its forms or describes it SHALL take these words from the adapter. A text of more than one line, a missing one or an unknown one SHALL be a setup error. Moving these words into the adapter SHALL NOT change the text of any prompt.

#### Scenario: A diagnosis prompt
- **WHEN** a hypothesis job is prompted in this repository
- **THEN** its prompt starts with `ChummerGenSR4 is a Windows Forms character generator.`, as it did before the adapter held the words

#### Scenario: A discovery prompt
- **WHEN** a scenario job is prompted in this repository
- **THEN** its prompt says that build mode opens in frmCreate and career mode in frmCareer, as it did before the adapter held the words

#### Scenario: A description of two lines
- **WHEN** the adapter's kind of program holds a line break
- **THEN** reading the adapter is a setup error

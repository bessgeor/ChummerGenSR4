# repository-adapter Specification

## Purpose
The file that holds what is true only of the repository the workflow works on, so that the program names no app by heart, and who may change it.

## Requirements

### Requirement: The workflow takes the repository's names from its adapter
`workflow/adapter.json` SHALL hold what is true only of the repository the workflow works on: the name the program gives itself to other tools, the file name of the app's executable, the folder of the original app, the folders the app is compiled from, the folders an app is run with besides, the file its English texts are read from, the name of the program's folder in the user's local application data, and the types of the app whose use opens a window outside the forms under test. The workflow SHALL read it once when it starts and SHALL take these values from it and from nowhere else. An adapter that cannot be read, lacks a value, holds an unknown one, or names a folder outside the repository SHALL be a setup error before any step runs.

#### Scenario: The values of this repository
- **WHEN** the workflow starts in this repository
- **THEN** the executable is `ChummerGenSR4.exe`, the original lies in `bin/`, the compiled folders are `Chummer/` and `Core/`, and a source snapshot holds them with `bin/data` and `bin/lang`

#### Scenario: An unknown value
- **WHEN** the adapter holds a value its schema does not know
- **THEN** reading it is a setup error that names the file

#### Scenario: A folder outside
- **WHEN** the adapter names the original's folder as `../bin`
- **THEN** reading it is a setup error

### Requirement: The loop cannot change the adapter
A repair, a proposal and an ability of the loop SHALL NOT change `workflow/adapter.json` or the code that reads it. Only a person changes them.

#### Scenario: A repair that edits the adapter
- **WHEN** a repair of the loop changes `workflow/adapter.json`
- **THEN** the change is outside its scope and is put back

### Requirement: Prompts take what they say about the app from the adapter
The adapter SHALL hold what prompts say about the app: its name, the name people call it by, what kind of program it is, one sentence on the app and its source folders, and what the folders it is run with hold, each as one line of text. Every prompt that names the app or describes it SHALL take these words from the adapter. A text of more than one line, a missing one or an unknown one SHALL be a setup error. Moving these words into the adapter SHALL NOT change the text of any prompt.

#### Scenario: A diagnosis prompt
- **WHEN** a hypothesis job is prompted in this repository
- **THEN** its prompt starts with `ChummerGenSR4 is a Windows Forms character generator.`, as it did before the adapter held the words

#### Scenario: A description of two lines
- **WHEN** the adapter's kind of program holds a line break
- **THEN** reading the adapter is a setup error

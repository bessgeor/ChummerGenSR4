# repository-adapter Specification

## Purpose
The file that holds what is true only of the repository the workflow works on, so that the program names no app by heart, and who may change it.

## Requirements

### Requirement: The workflow takes the repository's names from its adapter
`workflow/adapter.json` SHALL hold what is true only of the repository the workflow works on: the name the program gives itself to other tools, the file name of the app's executable, the folder of the original app and the SHA-256 of its executable, the files and folders beside that executable an app reads, the registry key that holds the app's own options with the names there that are no options, the folders the app is compiled from, the folders an app is run with besides, the file its English texts are read from, the name of the program's folder in the user's local application data, and the types of the app whose use opens a window outside the forms under test. The workflow SHALL read it once when it starts and SHALL take these values from it and from nowhere else. An adapter that cannot be read, lacks a value, holds an unknown one, or names a folder outside the repository SHALL be a setup error before any step runs.

#### Scenario: The values of this repository
- **WHEN** the workflow starts in this repository
- **THEN** the executable is `ChummerGenSR4.exe`, the original lies in `bin/`, the compiled folders are `Chummer/` and `Core/`, and a source snapshot holds them with `bin/data` and `bin/lang`

#### Scenario: An unknown value
- **WHEN** the adapter holds a value its schema does not know
- **THEN** reading it is a setup error that names the file

#### Scenario: A folder outside
- **WHEN** the adapter names the original's folder as `../bin`
- **THEN** reading it is a setup error

#### Scenario: What the capture runner is told
- **WHEN** the workflow or `npm run parity` starts the capture runner in this repository
- **THEN** the runner gets the executable, its hash, the files beside it and the registry key from the adapter

### Requirement: The loop cannot change the adapter
A repair, a proposal and an ability of the loop SHALL NOT change `workflow/adapter.json` or the code that reads it. Only a person changes them.

#### Scenario: A repair that edits the adapter
- **WHEN** a repair of the loop changes `workflow/adapter.json`
- **THEN** the change is outside its scope and is put back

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

### Requirement: The adapter holds the app's forms, its language call and its save proof
The adapter SHALL hold the form a character file opens in for each mode, the receiver and the method the app's code reads a language string with, and the scenario that proves a changed app saves every character file as the original does. Discovery, the interaction inventory and the save proof SHALL take them from it. The scenario's actions SHALL be case file actions, one of them SHALL save the file and open it again, and the last SHALL be a capture; any other scenario SHALL be a setup error.

#### Scenario: The values of this repository
- **WHEN** the workflow starts in this repository
- **THEN** a build mode file opens in `frmCreate` and a career mode file in `frmCareer`, a language string is read with `LanguageManager.Instance.GetString` or `GetString`, and the save proof is the scenario `goal-saves`

#### Scenario: A save proof that does not save
- **WHEN** the adapter's save proof has no action that saves the file and opens it again
- **THEN** reading the adapter is a setup error

### Requirement: Only the reader of a character file's facts is the app's own code
What is true only of the app and no value of the adapter can state SHALL be code in one named file, `workflow/src/discovery/character-facts.ts`, which reads what a character file says for discovery's jobs. Other code of the workflow SHALL use the facts only as that file's schema gives them.

#### Scenario: The facts of a fixture case
- **WHEN** discovery seals a context with a fixture case
- **THEN** the case's facts come from the reader in that file, and the prompt's words on them from the adapter

### Requirement: The workflow's code does not name the app
No file of `workflow/src/` or `parity/src/` SHALL name the app, one of its folders, forms or calls, or a term of its game, in code or in a comment, except the reader of a character file's facts. A workflow test SHALL fail for each line that does and SHALL name the file and the line. An ability of the loop SHALL NOT change that test or the adapter's.

#### Scenario: A form named in the code
- **WHEN** a file of `workflow/src/` compares a class name with `"frmCareer"`
- **THEN** the test fails and names that line

#### Scenario: A plain word
- **WHEN** a comment speaks of the core of a difference
- **THEN** the test passes

#### Scenario: An ability that adjusts the test
- **WHEN** an ability changes `workflow/tests/app-names.test.ts`
- **THEN** the change is refused

#### Scenario: A class of the capture tool
- **WHEN** a file of `parity/src/` declares a class `ChummerUiDriver`
- **THEN** the test fails and names that line

### Requirement: The adapter holds the class library's project file
The adapter SHALL hold the path of the project file of the app's class library. The check of a met goal SHALL look for long files in that file's folder, and the prompt that has a step written SHALL name that file.

#### Scenario: The prompt of a step
- **WHEN** a step toward a goal is written in this repository
- **THEN** the prompt says to look at `Core/Core.csproj`, as it did before the adapter held the path

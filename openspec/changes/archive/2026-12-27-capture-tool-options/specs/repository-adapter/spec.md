## MODIFIED Requirements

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

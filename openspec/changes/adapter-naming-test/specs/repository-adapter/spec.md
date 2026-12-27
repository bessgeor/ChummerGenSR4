## ADDED Requirements

### Requirement: The workflow's code does not name the app
No file of `workflow/src/` SHALL name the app, one of its folders, forms or calls, or a term of its game, in code or in a comment, except the reader of a character file's facts. A workflow test SHALL fail for each line that does and SHALL name the file and the line. An ability of the loop SHALL NOT change that test or the adapter's.

#### Scenario: A form named in the code
- **WHEN** a file of `workflow/src/` compares a class name with `"frmCareer"`
- **THEN** the test fails and names that line

#### Scenario: A plain word
- **WHEN** a comment speaks of the core of a difference
- **THEN** the test passes

#### Scenario: An ability that adjusts the test
- **WHEN** an ability changes `workflow/tests/app-names.test.ts`
- **THEN** the change is refused

### Requirement: The adapter holds the class library's project file
The adapter SHALL hold the path of the project file of the app's class library. The check of a met goal SHALL look for long files in that file's folder, and the prompt that has a step written SHALL name that file.

#### Scenario: The prompt of a step
- **WHEN** a step toward a goal is written in this repository
- **THEN** the prompt says to look at `Core/Core.csproj`, as it did before the adapter held the path

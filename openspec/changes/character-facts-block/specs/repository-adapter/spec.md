## REMOVED Requirements

### Requirement: Only the reader of a character file's facts is the app's own code
**Reason**: No code of the app's own is left in the workflow: the reader is now a block in the project's folder.
**Migration**: `workflow/blocks/character-facts.mjs`, listed in `workflow/blocks/blocks.json`; see the capability workflow-blocks.

## MODIFIED Requirements

### Requirement: The workflow's code does not name the app
No file of `workflow/src/` or `parity/src/` SHALL name the app, one of its folders, forms or calls, or a term of its game, in code or in a comment. A workflow test SHALL fail for each line that does and SHALL name the file and the line. An ability of the loop SHALL NOT change that test or the adapter's.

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

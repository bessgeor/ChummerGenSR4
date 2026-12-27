## ADDED Requirements

### Requirement: The project's block reads its fixture files
Discovery SHALL take what a fixture file says from the one block that the project or its packs list for `read-fixtures`. The block SHALL get the files in `input.files`, each with the path to read and the path it was copied from, and SHALL give in `output.facts` an object with at least one fact for each file, in the same order. The harness SHALL pass the facts on by the names the block gives them and SHALL NOT read a meaning into them. No such block, several of them, a `failed` answer, or facts of another number of files SHALL be a setup error; for a failed answer it SHALL hold every finding. Discovery SHALL ask for the facts of the files it shows before it builds anything.

#### Scenario: The characters of this repository
- **WHEN** discovery seals a context in this repository
- **THEN** each fixture's facts are those that `workflow/blocks/character-facts.mjs` read, the same as before it was a block

#### Scenario: Two broken files
- **WHEN** two fixture files lack an element the reader needs
- **THEN** discovery ends with a setup error that names both, before the build

#### Scenario: A project without a reader
- **WHEN** the project lists no block for `read-fixtures`
- **THEN** a discovery that shows fixture files is a setup error that says where to list one

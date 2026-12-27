# workflow-blocks Specification

## Purpose
Let a goal and the harness name the blocks they work with, and let a project bring blocks of its own that the harness runs without linking their code.

## Requirements

### Requirement: A block is found by its name in three homes
The harness SHALL look a block up by its name in its own list, in the lists of the packs the project names (`workflow/packs/<pack>/blocks.json` in the harness's folder), and in the project's list (`workflow/blocks/blocks.json`). A pack's block SHALL win over the core's and the project's over both, except that no list SHALL replace the block with the review. A project without a list SHALL have the core's blocks. An unknown name, a name for another place, a name listed twice, a name in two packs, a missing pack, a missing file of a block and a list that does not match its schema SHALL each be a setup error that names the file or the block.

#### Scenario: The project's block wins
- **WHEN** a pack and the project both list a block `tests`
- **THEN** the project's is used

#### Scenario: A list that replaces the review
- **WHEN** a pack or the project lists a block `develop-review`
- **THEN** reading the lists is a setup error

### Requirement: A pack's or a project's block runs as a separate program
The harness SHALL start such a block as a program of its own, in the folder of its list, with the paths of a JSON request and of the JSON answer it has to write as its last two arguments, and SHALL NOT import its code. The request SHALL hold a schema version, the block's name, the place, the folders of the project, of the work and of the proof, and the task and the goal's sentences where the place has them. The answer SHALL say `passed` or `failed`, list findings with their place in the code and name the files of proof. The request, the answer, the output and the proof SHALL stay in the run's folder, and a folder of an earlier run SHALL be refused.

#### Scenario: A block that finds something
- **WHEN** a block ends with status 0 and answers `failed` with a finding
- **THEN** the caller gets that answer, and the run is no error

#### Scenario: A failed answer without a reason
- **WHEN** a block answers `failed` without a finding
- **THEN** the run is a setup error

### Requirement: A block that breaks has judged nothing
A block that cannot start, ends with another status than 0 or from a signal, writes no answer or one that does not match its schema, names proof that is not in the folder of proof, or runs longer than its entry allows SHALL be a setup error that names the block and shows the end of its output. It SHALL never count as passed or as failed work, whatever it wrote before.

#### Scenario: An answer before a crash
- **WHEN** a block writes `passed` and then ends with status 1
- **THEN** the run is a setup error

#### Scenario: A block that hangs
- **WHEN** a block runs longer than the minutes of its entry
- **THEN** it is stopped, and the run is a setup error that says after how long

### Requirement: A block gets no keys
A block's environment SHALL hold no variable whose name says that it holds a key, token, secret, password or credential, and none that bills a model job to another account.

#### Scenario: A key in the environment
- **WHEN** the harness runs with `ANTHROPIC_API_KEY` set
- **THEN** a block does not see it

### Requirement: Whether a block judges follows from its places
A block for one of a goal's places (`build-task`, `check-task`, `close-wave`, `finish`) SHALL count as one that judges work. Only a block that does nothing but read fixture files (`read-fixtures`) SHALL NOT.

#### Scenario: A block for two places
- **WHEN** a block is listed for `read-fixtures` and `finish`
- **THEN** it counts as one that judges

### Requirement: The loop cannot change how blocks are found and run
A repair, a proposal and an ability of the loop SHALL NOT change the code that finds and runs blocks, its tests, or a list of blocks.

#### Scenario: A repair that edits the project's list
- **WHEN** a repair changes `workflow/blocks/blocks.json`
- **THEN** the change is out of its reach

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

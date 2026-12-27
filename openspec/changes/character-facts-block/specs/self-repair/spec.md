## MODIFIED Requirements

### Requirement: What judges the loop is out of its reach
A repair, which the loop merges itself, SHALL change only the files `workflow/src/self/self-scope.ts` lists and the files of the project's own blocks that judge nothing, and add tests only as new files. A file that a judging block uses too SHALL count as judging. While the project lies in another repository than the harness, its blocks SHALL be out of reach, since a repair is made in the harness's. What a job changed besides SHALL be put back. It SHALL change no existing test, CI, package, goal, measurement, grading, publishing, parity tool or this module, delete no file, and hold no path, name or key of the machine. A program SHALL check this before a reviewer sees the change.

#### Scenario: A change of a grader
- **WHEN** a repair changes a file in `workflow/src/evals/`
- **THEN** it is refused before its review, and the developer is told

#### Scenario: The project's reader of its fixture files
- **WHEN** a repair changes `workflow/blocks/character-facts.mjs` and the project is the harness's own repository
- **THEN** the change is within its reach, and is published as the harness's own like any other repair

#### Scenario: The list of blocks
- **WHEN** a repair changes `workflow/blocks/blocks.json`
- **THEN** the file is put back

### Requirement: A proposal has limits too
A proposal SHALL change or add only source files in the folders of `workflow/src/` that judge and in `parity/src/`, besides what a repair may change and the files of the project's own blocks that judge while the project lies in the harness's repository, add tests only as new files, and add the files of one new OpenSpec change of its own, which count toward no size limit. The specs, every other change and OpenSpec's settings SHALL stay out of its reach. It SHALL NOT touch a goal, an existing test, the known differences, CI, a package or project file, publishing, what reads a change for the guard, or `workflow/src/self/`, nor delete a file. A new test of the parity tools SHALL show no window and send no input. CI SHALL check with the base branch's checker the files and that the new tests fail without the change and pass with it, and `gate` SHALL need that.

#### Scenario: A lower goal
- **WHEN** a proposal changes `workflow/goals/coverage.json` or removes a test
- **THEN** it is refused before its review, and by CI

## ADDED Requirements

### Requirement: Abilities and proposals bring their text for the specs
An ability SHALL bring a new OpenSpec change `ability-<title>-<id>` with text for the specs that says how the program now behaves and fails; a proposal SHALL bring `proposal-<title>-<id>`, with such text when a requirement changes. The developer job SHALL write only that text. Before a review job reads the change, the pinned OpenSpec CLI SHALL validate the text strictly and archive it on a copy of the specs it names; what the CLI refuses, or a missing text of an ability, SHALL go back to the developer. A CLI that cannot run SHALL end the work, recorded as cut short. After the checks the program SHALL write the other files of the change as for a repair, with `Origin: evolution`, and commit them with the code, a revision's anew. The change SHALL stay open in the pull request, which SHALL say that whoever merges it archives it.

#### Scenario: A requirement that does not exist
- **WHEN** an ability's text modifies a requirement that its spec does not have
- **THEN** it goes back to the developer with the CLI's message, and no review job runs for it

#### Scenario: An approved ability
- **WHEN** an ability passed its trial
- **THEN** its commit holds an open change with a proposal, a design, tasks, a verification and the text for the specs
- **AND** the specs themselves are unchanged

#### Scenario: A proposal that changes no requirement
- **WHEN** a proposal's developer writes no text for the specs and the reviewer approves
- **THEN** its change is marked `skip_specs: true` and says so

## MODIFIED Requirements

### Requirement: A proposal has limits too
A proposal SHALL change or add only source files in the folders of `workflow/src/` that judge and in `parity/src/`, besides what a repair may change, add tests only as new files, and add the files of one new OpenSpec change of its own, which count toward no size limit. The specs, every other change and OpenSpec's settings SHALL stay out of its reach. It SHALL NOT touch a goal, an existing test, the known differences, CI, a package or project file, publishing, what reads a change for the guard, or `workflow/src/self/`, nor delete a file. A new test of the parity tools SHALL show no window and send no input. CI SHALL check with the base branch's checker the files and that the new tests fail without the change and pass with it, and `gate` SHALL need that.

#### Scenario: A lower goal
- **WHEN** a proposal changes `workflow/goals/coverage.json` or removes a test
- **THEN** it is refused before its review, and by CI

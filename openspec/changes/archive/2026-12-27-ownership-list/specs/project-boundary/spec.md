## ADDED Requirements

### Requirement: Every tracked file is on one side
`ci/ownership.json` SHALL put every tracked file of the repository on the harness's side or on the project's, by its folder or by its own path; the longest entry that covers a file SHALL decide. CI SHALL fail for each file on neither side or on both, and for an entry that covers no file or repeats what a larger folder says, and SHALL name it.

#### Scenario: A new file in a known folder
- **WHEN** a change adds `workflow/src/new.ts`
- **THEN** it is the harness's without a new entry

#### Scenario: A new folder
- **WHEN** a change adds `workflow/new/file.ts` and no entry covers it
- **THEN** CI fails and names the file

#### Scenario: A spec of the app
- **WHEN** the side of `openspec/specs/core-library/spec.md` is asked
- **THEN** it is the project's, though `openspec/specs/` is the harness's

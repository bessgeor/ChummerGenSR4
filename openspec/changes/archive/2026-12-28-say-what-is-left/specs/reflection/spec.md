## ADDED Requirements

### Requirement: Findings left to a person are named
`npm run retro -- findings` SHALL say of each open finding of kind tooling debt, of the last retro of its kind, that it is left to a person when the runs it names worked for no goal or for one that is met or not approved, with that reason.

#### Scenario: Runs from before goals
- **WHEN** the runs of a finding worked for no goal
- **THEN** the command says that the finding is left to a person because of that

#### Scenario: A finding whose turn comes
- **WHEN** the runs of an open finding worked for a goal that is approved and not met
- **THEN** the command does not call it left to a person

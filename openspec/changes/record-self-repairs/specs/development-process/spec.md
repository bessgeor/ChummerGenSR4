## MODIFIED Requirements

### Requirement: Changes are proposed as OpenSpec changes
Every change to the repository SHALL be an OpenSpec change under `openspec/changes/<change-name>/` using the `spec-driven` schema. It SHALL contain a proposal, a design, spec deltas (or an explicit `skip_specs: true` opt-out when no behavior changes), and a task list of about eight tasks at most. Each change SHALL be delivered as exactly one pull request, on a branch named after the change. A pull request the parity loop opens for its own fixes, tunings or discovered cases SHALL need no change. One for a repair of its own code SHALL hold its change already archived.

#### Scenario: Planning artifacts come first
- **WHEN** a contributor starts a change
- **THEN** the first commit on the change's branch contains its proposal, design, spec deltas and tasks
- **AND** implementation commits follow that commit

#### Scenario: One change per pull request
- **WHEN** a pull request that the parity loop did not open is opened
- **THEN** it adds or archives exactly one OpenSpec change
- **AND** its branch is named after that change

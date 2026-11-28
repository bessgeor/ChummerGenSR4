## ADDED Requirements

### Requirement: Scenario jobs are scored and certified on yield
A scenario record SHALL be labelled with its `yield`: the number of controls and bindings its plan's captures proved that no earlier registry entry for the same source hash proved. An abstention, an `invalid-plan` and a `failed-plan` SHALL yield 0. Scenario eval runs SHALL score `yield`, `certify --metric yield --min-pass <rate>` SHALL certify on the share of test items whose yield is above 0, and `npm run eval -- tune` SHALL accept `yield` as the metric of a scenario tuning.

#### Scenario: Yield of a plan that proves only known coverage
- **WHEN** a captured plan proves only controls that a registry entry for the source hash already proved
- **THEN** its record's yield is 0 and its target's attempt is `no-new-proof`

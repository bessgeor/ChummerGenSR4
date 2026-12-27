## ADDED Requirements

### Requirement: Each kind of task has retro numbers
The settings SHALL say after how many ended tasks a kind of task looks back, in the same form as for a job kind: its own entry where there is one, and the default for what that leaves out. A kind of task that the program does not know SHALL be a setup error.

#### Scenario: Only the step is given
- **WHEN** the entry of `discovery` names only `thenEvery`
- **THEN** its first retros are due at the default's counts

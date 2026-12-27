## ADDED Requirements

### Requirement: A coverage goal can be worked on by itself
A thread with `--goal` and the name of a coverage goal SHALL cover as one does whose goal waits for it. Its `goal` stage SHALL end with the goal met once every measure reaches its percentage, and unmet with every measure otherwise, and SHALL take no step.

#### Scenario: All is covered
- **WHEN** a thread with `--goal coverage` finds every measure reached
- **THEN** the thread's goal is met, and no model job of the goal ran

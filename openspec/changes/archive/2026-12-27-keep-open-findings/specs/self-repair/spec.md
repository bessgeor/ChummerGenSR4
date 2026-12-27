## ADDED Requirements

### Requirement: A cut-off revision leaves what was open
A revision of a proposal SHALL record what its last round left open before the next round starts. A revision that goes on from its unpushed work SHALL be told, also when the earlier one was killed. It SHALL NOT be published.

#### Scenario: The loop failed meanwhile
- **WHEN** a revision is ended while it answers a window test that failed, and the next one starts
- **THEN** it starts from the last committed round and is told how that test failed

## ADDED Requirements

### Requirement: A try's rounds come from the shared block
The rounds of developer and reviewer of a try without fix changes SHALL be decided by the block that goal steps use. The block SHALL be told the try's rules: as many rounds as the reviews ask for, one more unreviewed round after the last review that may ask for changes, a failed review or a declined revision leaves the change to the build, and a failed job of the developer fails the try.

#### Scenario: The last review asks for changes
- **WHEN** the last review that a try may have asks for changes
- **THEN** the developer gets one more round, which nobody reviews, and the change goes to the guard and the build

#### Scenario: A revision is declined
- **WHEN** the developer answers a review that it cannot make the revision
- **THEN** the change it had made goes to the guard and the build

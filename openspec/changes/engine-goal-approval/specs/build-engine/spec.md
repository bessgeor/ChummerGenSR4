## ADDED Requirements

### Requirement: Only the approved goal is built
A person's approval of a goal for the engine SHALL hold a fingerprint of the goal's file without the approval, of its intent and of its decisions. The build SHALL compare it before each wave, before each repair and before its result counts. Without a matching approval the build SHALL wait for a person, and after a new approval it SHALL go on without repeating finished work. Line ends SHALL not count as a change.

#### Scenario: A changed intent
- **WHEN** the intent, the decisions or the goal's file change after the approval
- **THEN** no further wave starts, and the build says that a person has to approve the goal

#### Scenario: Approved again
- **WHEN** a person approves the changed goal and the build is started again
- **THEN** it goes on with the next wave, and finished tasks stay finished

#### Scenario: An approval of the measure alone
- **WHEN** a goal's approval has no fingerprint
- **THEN** the engine builds nothing for it

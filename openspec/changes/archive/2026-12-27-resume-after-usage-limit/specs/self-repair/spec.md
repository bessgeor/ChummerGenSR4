## ADDED Requirements

### Requirement: Work on the program goes on after a usage limit
A repair of the program, a new ability and the revision of one SHALL wait for a usage limit as diagnosis does, and then run the job that it stopped again; the plan and the rounds before it SHALL stay done. A stop request and the end of the work SHALL end the wait.

#### Scenario: Limit in a review
- **WHEN** the review of a repair of the program meets a usage limit
- **THEN** the review runs again after the wait, and neither the plan nor the developer's job does

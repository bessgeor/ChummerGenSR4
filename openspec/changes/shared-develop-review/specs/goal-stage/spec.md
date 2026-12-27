## ADDED Requirements

### Requirement: A step's rounds come from the shared block
The rounds of developer and reviewer of a step SHALL be decided by the block that repair tries use. The block SHALL be told the step's rules: the rounds and reviews of the thread's settings, and that the step is given up after the last refusal, a failed review or a declined revision, while a failed job of the developer gets another round that is told what is still open. The step's state SHALL be saved between two jobs.

#### Scenario: The developer's job fails
- **WHEN** a job of the developer that was to answer a failed build fails and rounds are left
- **THEN** the next round is told the build's failure and that the last job did not finish it

#### Scenario: The last review asks for changes
- **WHEN** the last review that a step may have asks for changes
- **THEN** the step is given up with the review's findings as the reason

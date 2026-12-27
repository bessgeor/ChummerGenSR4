## ADDED Requirements

### Requirement: Rounds of work on the program come from the shared block
What is due after each job of a developer or a reviewer SHALL be decided by the block that the repair tries and the goal steps use, with these rules: the rounds are limited and the refusing reviews are not; a developer's job that failed uses a round; a review that failed and a developer who is stuck end the work. A finding of a step SHALL stay open until a later round gets past that step, the last two of a step that checks several things, and the developer SHALL be told all that is open.

#### Scenario: A round that ends early
- **WHEN** the checks refused a change and the next round breaks the program's rules
- **THEN** the developer is told of the rules first and also of what the checks refused

#### Scenario: A step that was passed
- **WHEN** a review asked for a change, and the checks refuse the next round
- **THEN** the developer is told of the checks and no longer of the review

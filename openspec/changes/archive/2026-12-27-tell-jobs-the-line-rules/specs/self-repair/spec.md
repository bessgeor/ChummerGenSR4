## MODIFIED Requirements

### Requirement: Each round of a change knows what is open
A job that goes on with a change of the program SHALL be told, in every round, what did not pass last, what an earlier round left open and no later one was shown to answer, what its open pull request asks for, how many lines the change has of those it may have, with its largest files, and for an ability its last trial. A size limit SHALL NOT be a reason to take away, rename or merge a test case. A job that writes or reviews a change SHALL be told by examples which lines the program refuses, and the examples SHALL be refused by the same patterns. A revision of an open pull request SHALL be told that the change's own published tests count as existing ones.

#### Scenario: The rules refuse a round
- **WHEN** a revision answers a comment, and its second round breaks a rule
- **THEN** the third round is told the rule, the comment, and what the first round's trial left open

#### Scenario: A line the program refuses
- **WHEN** a job is asked to write a change that may hold C#
- **THEN** its first prompt names what the program refuses there, before a round is lost to it

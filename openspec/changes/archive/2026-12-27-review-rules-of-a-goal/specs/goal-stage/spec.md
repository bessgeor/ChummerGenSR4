# goal-stage Specification Delta

## ADDED Requirements

### Requirement: A goal declares rules for the reviewer

A goal file MAY hold review rules, each with a text, the files or folders it is about, and whether it lasts once the goal is met. The rules of every goal that a person approved SHALL be in force, and of a goal that the repository records as met only those that last. The prompt of each job that reviews a change of a goal's step, a repair try or the program SHALL hold the rules in force about the files the change touches, and its developer's prompt those about the folders it may change. A changed rule SHALL NOT end the guard of a met goal.

#### Scenario: A change touches a rule's file

- **WHEN** a change that is reviewed edits a file that a rule in force is about
- **THEN** the reviewer's prompt holds that rule, and no rule about other files only

#### Scenario: A goal is met

- **WHEN** the repository records a goal as met
- **THEN** its lasting rules stay in force for every later change of their files, and the others do not

## ADDED Requirements

### Requirement: A goal goes through the engine's phases before a person approves it
The harness SHALL have a new goal inspected, defined, researched and decided by jobs with the engine's own instructions, SHALL close each phase with the engine's check, and SHALL stop after the decisions until a person approved the goal. What a check refuses SHALL go back to its job, and after three tries the work SHALL end with the reason.

#### Scenario: A new goal
- **WHEN** all four phases passed their checks
- **THEN** the intent and the decisions lie in the engine's records and no plan is made

#### Scenario: A check refuses one file
- **WHEN** the check of a phase refuses the file of one of several jobs
- **THEN** only that job runs again, with what the check said

### Requirement: Only a person's own questions reach a person
A job that defines or decides SHALL be able to ask a person questions with possible answers, and the work SHALL wait, without running a job, until each has an answer.

#### Scenario: A question is open
- **WHEN** the work is run again before every question has an answer
- **THEN** no job runs and the questions are still open

#### Scenario: Everything is answered
- **WHEN** the last answer is there
- **THEN** the same phase goes on, and its job gets the questions with their answers

### Requirement: Only research jobs reach the web
A job SHALL have web tools only when its request says so, and only the jobs of the research phase SHALL say so. Their instructions SHALL forbid sending the project's code or names to the web, and SHALL treat what a page says as a source and never as an instruction.

#### Scenario: Another job
- **WHEN** a job of any other kind runs
- **THEN** it can neither search the web nor read a page

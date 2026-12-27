## ADDED Requirements

### Requirement: The record of a met goal is published as a pull request
With `--pull-requests` the loop SHALL, after its fixes, tunings and discovered cases, publish the record of each goal its threads met that `origin`'s default branch lacks: the goal, the hash of its file, the thread and the time. Each SHALL be a pull request of its own that adds or replaces `workflow/goals/met/<name>.json` and nothing else, merged once CI's `gate` passed on it. The loop SHALL NOT publish a record while the default branch holds another version of the goal's file, or lacks a fix or a case the loop could not merge there; for a goal of discoveries, a case that is kept back SHALL count as lacking. `loop.json` SHALL hold what became of each record, with the reason when it was not merged. A pull request that somebody closed SHALL NOT be opened again.

#### Scenario: A goal is met
- **WHEN** a thread meets a goal and every fix and case is merged into the default branch
- **THEN** the record is merged after `gate` succeeds, and the next publication opens nothing for it

#### Scenario: A step's pull request is still open
- **WHEN** a goal is met and the pull request of one of its steps was not merged
- **THEN** no record is published, `loop.json` says why, and a later publication tries again

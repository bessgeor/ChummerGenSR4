## ADDED Requirements

### Requirement: Kinds of task look back, too
The harness SHALL count the ended tasks of four kinds and give each kind retros by its own numbers: a fix of one difference in one thread, a goal step, a discovery, and a change of the harness's own code. A task SHALL count once: when one of its jobs has ended by the rule for runs and none of them waits for something, or two days after its last job. It SHALL NOT count when every one of its jobs was cut short. A new prompt version or model SHALL NOT start the count of a kind of task again.

#### Scenario: A difference repaired twice
- **WHEN** a thread diagnosed one difference, repaired it twice and reviewed both repairs, and has concluded
- **THEN** these jobs are one fix that counts

#### Scenario: An open proposal
- **WHEN** the pull request of an ability is still open
- **THEN** that change of the harness does not count

### Requirement: A retro of tasks sees every job of a task together
A retro of a kind of task SHALL be given the new ended tasks since its last retro, each with its jobs in order, and some of them in full. A finding SHALL name the tasks that show it and go to an eval case or to tooling debt. Jobs about hidden subjects of tuning SHALL be left out, and the task SHALL say how many were.

#### Scenario: A hidden hypothesis
- **WHEN** a fix began with a hypothesis about a subject of the hidden half
- **THEN** the retro sees the repair and its review, and that one job is not shown

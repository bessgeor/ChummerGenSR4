# reflection Specification Delta

## ADDED Requirements

### Requirement: A goal looks back once it ended

Once threads of the machine met a goal, or gave it up because its steps would break met goals, the supervisor SHALL start a retro of that goal before the retros of the kinds of job and task, under the same limits, once for each such end. The retro SHALL be given the goal, one line for every task that worked for it up to the newest 400, numbers over all of them with what the goal's measure still found after each merged step, and some tasks in full. Jobs about hidden subjects of tuning SHALL be left out, and a task SHALL say how many were. A finding SHALL name the tasks that show it and go to an eval case or to tooling debt. A retro of a goal that has not ended SHALL be a trial.

#### Scenario: A goal is met

- **WHEN** a thread met a goal and jobs that worked for it are recorded
- **THEN** the loop starts one retro of the goal, and no second one

#### Scenario: A blocked goal is met later

- **WHEN** a goal had a retro after it was blocked, and is met after a person had it tried again
- **THEN** the loop looks back on the whole way once more

#### Scenario: A look in between

- **WHEN** a person asks for a retro of a goal that is still worked on
- **THEN** its findings are stored as a trial, and the retro after the goal's end still runs

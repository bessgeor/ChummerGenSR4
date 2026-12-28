## ADDED Requirements

### Requirement: A plan is made only for an approved goal
The harness SHALL have the engine's planner write the next tasks of a goal only while a person's approval of the goal holds, and SHALL compare the approval again before the plan is approved. No person SHALL be asked to approve a plan.

#### Scenario: The goal changes while it is planned
- **WHEN** the goal's file, intent or decisions change after the planner started
- **THEN** the plan is not approved, and the planning goes on without repeating its jobs once the goal is approved again

### Requirement: Only the plan is taken from the planner
The harness SHALL take the plan and its task files from the planner's folder and nothing else, and SHALL put its own checks in the place of the ones the planner wrote.

#### Scenario: The planner changes the intent
- **WHEN** a planner changes the approved intent beside writing its plan
- **THEN** the project keeps the approved intent and gets the plan with the harness's checks

### Requirement: A plan is attacked before it is built
A plan SHALL be approved only after the engine's gate, the harness's rules for a task and a second agent found nothing wrong with it. What they find SHALL go back to the planner, and after three plans the planning SHALL end.

#### Scenario: The second agent finds a flaw
- **WHEN** the second agent sends a plan back
- **THEN** the planner gets its findings with the plan, and the changed plan is checked and attacked again

#### Scenario: A rule is broken
- **WHEN** a task names files outside the goal's folders, or the engine's gate refuses the plan
- **THEN** the plan goes back to the planner and no second agent is asked

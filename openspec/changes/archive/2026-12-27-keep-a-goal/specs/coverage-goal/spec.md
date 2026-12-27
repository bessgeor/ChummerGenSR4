## ADDED Requirements

### Requirement: A met coverage goal is kept by a declared way to every item
A thread that finds every measure of a coverage goal reached SHALL declare for each counted item that was reached one stored case that reaches it, with a hash of that case's actions and character. The goal SHALL be met only when these ways pass the check below, and its record SHALL be published only together with them, as `workflow/goals/ways/<name>.json`.

The check SHALL list every control, action, message and tooltip that the goal counts from the source as it is, without a build, a window or a model. An item SHALL have a way when a declared case names it, a case file still has that case with the same actions and character, and every control the case uses is in the source. The methods, the properties and the saved characters SHALL be those the ways declare, since they are counted on the released app. The check SHALL fail when a measure's items with a way are fewer than the goal asks for, and SHALL name the items without one and the cases that are no way any more. That a case still shows what it showed SHALL be left to the comparison.

Every kind of action that a case can declare SHALL be performed by the capture tool, which a test of the tool shows for all of them.

#### Scenario: A new button
- **WHEN** the coverage goal was met and a pull request adds a button to a form
- **THEN** the job fails and names the button and its click as items that no case reaches

#### Scenario: A case is removed
- **WHEN** a pull request removes a stored case that a way names
- **THEN** the job fails and names the case and what it reached

#### Scenario: A control is taken out
- **WHEN** a pull request removes a control that no declared case uses
- **THEN** the control needs no way and the check passes

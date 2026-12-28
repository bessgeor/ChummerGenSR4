## MODIFIED Requirements

### Requirement: An ability is shown in the real app
Before it is published, an ability SHALL be approved by a review job of another model, everything SHALL compile with it, its new tests SHALL pass with it and not without it, and the existing tests it adjusts SHALL pass. The changed capture tool SHALL then use it in a trial on both apps, on the desktop lanes the loop may use; no action SHALL be optional, every action SHALL succeed, the original app SHALL look different after it, and the same trial SHALL NOT pass with the unchanged tool. The trial SHALL record the UI trees, and the changed program SHALL measure the coverage of its run, as if every capture matched: at least one of the items the ability was planned for SHALL count as covered by it, or the change SHALL go back to the developer. When an action of the trial fails, the developer SHALL be told which one, on which app, and the reason the capture tool gave. The window tests the change adds SHALL then run on such a lane; a test that fails SHALL send the change back at most twice within the six rounds, after which the pull request SHALL name the failed tests without their messages and CI settles them; tests that do not build or take too long SHALL always send it back. The reviewer SHALL see the trial and the window tests before they run. The changed tool and the window tests SHALL get no key and twenty minutes for each process, and SHALL NOT start while the loop or its lane is paused. The trial, the differences it shows between the apps and how many planned items it covers SHALL be in the pull request.

#### Scenario: An ability that does nothing
- **WHEN** the original app looks the same before and after the ability was used
- **THEN** the change goes back to the developer, within six rounds

#### Scenario: An ability the coverage does not recognize
- **WHEN** the trial passes on both apps, and the changed program counts none of the planned items as covered by its run
- **THEN** the change goes back to the developer, who is told so with the planned items, and nothing is pushed

#### Scenario: A window test that fails here
- **WHEN** the trial passes and a window test of the change fails on the lane for the first or second time before the last round
- **THEN** the change goes back to the developer with the test and its message, and nothing is pushed

#### Scenario: A window test that keeps failing here
- **WHEN** a window test of the change fails on the lane for the third time
- **THEN** the change is proposed, and the pull request names the test

#### Scenario: An action of the trial fails
- **WHEN** the trial's second action fails on the original app
- **THEN** the next round is told that app, the action with its place in the trial, and the tool's reason

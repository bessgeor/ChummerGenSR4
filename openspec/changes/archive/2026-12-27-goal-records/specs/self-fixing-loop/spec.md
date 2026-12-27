## MODIFIED Requirements

### Requirement: The outcome records the thread's discovery
`outcome.json` SHALL hold `discovery`: null when the thread did not discover, else the discovery thread, its exit status, the scenarios it admitted, those of them that differ and the path of its `discovery.json`. The thread's outcome SHALL stay about its planned scope: a scenario admitted by its discovery SHALL NOT change it. `outcome.json` SHALL also hold `goal`: null when the thread did not work toward a goal, else its name, whether it is met and why not, what the goal's measure still found before and after, and the steps merged, accepted but not merged (with the reason) and rejected. A goal with an accepted step that was not merged SHALL be unmet, and the uses after SHALL be those of the last merged step. The goal SHALL NOT change the outcome either, and its model time SHALL count in the measures.

#### Scenario: Clean scope with an admitted scenario
- **WHEN** a thread's planned scope has no finding and its discovery admits a scenario that differs
- **THEN** the outcome is `verified_for_scope` and `outcome.json` lists the admitted scenario as differing

#### Scenario: Accepted and not merged
- **WHEN** the last step meets the goal and conflicts with a commit the branch gained meanwhile, so it is not merged
- **THEN** `outcome.json` says that the goal is unmet and why the step was not merged

#### Scenario: An unmet goal
- **WHEN** a thread's scope is clean and its goal is not met
- **THEN** the outcome is `verified_for_scope`, `outcome.json` says that the goal is unmet, and the thread exits as it would without a goal

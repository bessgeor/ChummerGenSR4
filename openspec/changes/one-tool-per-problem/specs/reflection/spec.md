## MODIFIED Requirements

### Requirement: Work after the merge decides whether a tool helped
Only runs or tasks that started after the tool's merge was taken in SHALL count toward the target of its finding. When they miss it, or when the pull request was closed without a merge, the loop SHALL try at most once more and tell the new plan what was tried and why it ended. A try that answered several findings SHALL count for each of them, but a finding that no tool was built for by itself SHALL still get one.

#### Scenario: A tool that did not help
- **WHEN** a tool is merged and enough later runs still miss the target
- **THEN** the loop starts a second try, and after that none

#### Scenario: Only joined so far
- **WHEN** two shared tools that a finding was joined to were closed without a merge
- **THEN** the finding is still due for a tool of its own

## ADDED Requirements

### Requirement: One tool answers findings of the same problem
The plan of a tool SHALL be shown the other open findings about work for the same goal, and SHALL name those that its change answers because they have the same cause. The loop SHALL refuse a plan that names any other finding. The named findings SHALL be shown to the developer and the reviewer and in the pull request, and nothing else SHALL be built for them while it is open. Each SHALL be held against its own measure.

#### Scenario: The same problem seen twice
- **WHEN** the retros of discoveries and of scenarios both found that the reason of a failed plan is lost
- **THEN** one pull request names both findings with their measures

#### Scenario: Helped only one
- **WHEN** later work reaches the target of one joined finding and misses that of the other
- **THEN** the first is solved and the other is due again

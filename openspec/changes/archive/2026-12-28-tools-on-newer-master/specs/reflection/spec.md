## MODIFIED Requirements

### Requirement: Missing tools are built as a part of a goal
With self-repair on, and when no ability is due, the loop SHALL build what a finding of kind tooling debt asks for beside its threads, when the finding is of the last retro of its kind, its target is not reached and the runs it names worked for a goal that is approved and not met. The goal's own work SHALL go on meanwhile. The result SHALL be a pull request under the rules for proposals, which the loop does not merge, and at most one SHALL be open at a time. It SHALL be made from the newest commit of the default branch, also when the running program is older. It SHALL NOT start while that commit changes the packages the program needs, or while the program in the checkout differs from what the checkout last took from the default branch.

#### Scenario: A finding about a running goal
- **WHEN** the last retro of reviews found that reviews of the goal's steps repeat an objection
- **THEN** the loop opens a pull request that names the goal, the finding and its target

#### Scenario: A finding about a goal that is met
- **WHEN** the runs that a finding names worked for a goal that is met
- **THEN** nothing is built for it

#### Scenario: The default branch is newer
- **WHEN** the harness was merged to since the running thread started, and a tool is due
- **THEN** it is made from the merged code, and the checkout stays as it is

#### Scenario: A finding the code has solved
- **WHEN** the plan shows that the present code already does what the finding asks for
- **THEN** the finding is recorded as solved with the reason, and no change is written

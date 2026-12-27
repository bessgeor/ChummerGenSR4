# workflow-loop Specification Delta

## ADDED Requirements

### Requirement: Ready goals are worked on side by side

While a supervised loop with `--goals` and `--pull-requests` runs a thread for a goal, the supervisor SHALL start a loop for every further ready goal that agents change the source for, when its areas are apart from those of the loop's goal, of every goal with an unfinished loop of its own and of every ready goal approved before it. A goal that comes after another SHALL get one only when the repository holds the other's record. None SHALL start while memory is short or the subscription has little room. The loop SHALL take no goal that has a folder, and none that shares areas with one whose loop is unfinished. A loop that has nothing else to do SHALL wait for the others and then look for goals again.

#### Scenario: Two goals with different files

- **WHEN** the loop works on one goal and another with other areas is approved
- **THEN** both are worked on at the same time

#### Scenario: Two goals with the same files

- **WHEN** two ready goals share an area
- **THEN** the one approved first is worked on, and the other waits

### Requirement: A goal beside the loop has a clone of its own

Such a goal SHALL have a clone of the repository next to the loop's folder, with its own program, packages, output and loop, kept until a person removes it. After each thread its loop SHALL end its process, and the clone SHALL merge the default branch before the next one; a conflict SHALL leave the clone as it was. The loop SHALL run no discovery and no tuning. A stop request or a pause of the loop SHALL hold for it, too. After three failures in a row it SHALL be left for a person.

#### Scenario: Another goal was merged

- **WHEN** a thread of a goal ended and the default branch has a step toward another goal
- **THEN** the goal's folder has that step before its next thread starts

#### Scenario: The loop is asked to stop

- **WHEN** a person asks the loop to stop
- **THEN** every loop beside it ends with the thread it runs, and goes on when the loop is started again

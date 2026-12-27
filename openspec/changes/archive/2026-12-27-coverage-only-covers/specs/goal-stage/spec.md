## MODIFIED Requirements

### Requirement: A thread works toward its goal once nothing is left to fix
A thread with a goal SHALL enter the `goal` stage when none of its clusters may have another attempt, no fix was promoted and no capture or compare of its plan had execution failures. It SHALL measure the accepted source and, while the goal is not reached, take one step after another, at most the profile's `goal.steps` (default 3), and start none after `goal.budgetMinutes` (default 240) of model time. When the thread's source holds edits of files that the branch it started on lacks, no step could be merged, so the stage SHALL end with the goal unmet, naming the files, before any other work. Before the thread's first step it SHALL run every test project of the goal on the accepted source; when they fail there, the stage SHALL end with the goal unmet and say why. A planner that knows no next task SHALL end the stage. While its coverage goal is not met or no build was compared, the stage SHALL take no step (see `coverage-goal`). The accepted source SHALL be built in the thread's own folder before it is measured or compared with. After the stage the thread SHALL discover only when its scope showed no difference and no step was promoted, or while it only covers for a coverage goal that is not met.

#### Scenario: Uncommitted edits
- **WHEN** a thread starts while `Core/Options.cs` has an uncommitted edit
- **THEN** the goal is unmet, its reason names the file, and no job, test or build of the stage runs

#### Scenario: Tests this machine cannot pass
- **WHEN** a test of the app fails before the first step in every run
- **THEN** no job runs, and `goal.json` names the test as the reason the goal is unmet

#### Scenario: A fix comes first
- **WHEN** a thread with a goal promotes a fix
- **THEN** it concludes without entering the stage, and the next thread, whose captures show the fix, works toward the goal

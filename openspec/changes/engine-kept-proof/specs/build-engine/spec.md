## ADDED Requirements

### Requirement: A proof belongs to exactly the checked code
The harness SHALL keep a proof only for code whose checks all passed, by the git tree of all its files except the engine's records in `.project/` and files that git ignores. A proof of a task's checks and a proof of all checks on a combined result SHALL be of two kinds, and one SHALL NOT count as the other.

#### Scenario: One changed character
- **WHEN** a file differs from the proven code in one character, or a file was added or removed
- **THEN** there is no proof for that code

#### Scenario: The engine's log
- **WHEN** only files of `.project/` changed since the proof
- **THEN** the proof holds

### Requirement: The engine takes a task in only with its proof
The check in a task's file SHALL run no build and no test. It SHALL pass only when the harness keeps a proof of the task's kind for the code in the folder where it runs, and SHALL fail when the harness gave the engine no place to look. It SHALL name no path of the machine.

#### Scenario: A proven task
- **WHEN** the engine checks a task whose code is what the harness checked and reviewed
- **THEN** the task lands, and its log names the proof

#### Scenario: A change after the check
- **WHEN** a file of the task was changed after the harness checked it
- **THEN** the engine takes nothing of the task in

### Requirement: The combined result of a wave is checked once
The harness SHALL run every check of a goal's step on what all tasks taken in since the accepted source make together: the build, the goal's measure, the met goals, all tests, the saved characters and the comparison with the original. It SHALL keep a proof of all checks only when each passed. Otherwise it SHALL say what failed, and whether a check could not run to its end. Code that passed SHALL NOT be checked again.

#### Scenario: Tasks that fail only together
- **WHEN** two tasks passed alone and a test fails on their combined result
- **THEN** the wave has no proof, and the failure is told

#### Scenario: A disturbed desktop
- **WHEN** a check cannot run to its end
- **THEN** that is no verdict on the code, and the next call checks again

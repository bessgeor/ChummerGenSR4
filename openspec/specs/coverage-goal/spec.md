# coverage-goal Specification

## Purpose
Defines how much of the app the cases must compare with the released one before a goal that restructures the source takes a step, what counts as compared, and how what is missing is shown.

## Requirements

### Requirement: A goal can wait for a coverage goal
A goal file MAY name in `after` a coverage goal, another file of `workflow/goals/`, which SHALL hold the percentage of each measure to reach, the library whose methods are counted, the methods set aside with the reason, what the measures cannot see, and how many targets a thread's discovery takes meanwhile. A file that is missing or breaks its schema SHALL be a setup error before anything runs. While the coverage goal is not met, the `goal` stage SHALL measure it before any other phase and SHALL end with the goal unmet, before any model job, when a measure is below its percentage; the reason SHALL give every measure. When it is met the stage SHALL go on in the same thread, and later threads SHALL NOT measure it again until its file changes. Meanwhile `--case`, `--capture`, `--case-file`, `--threshold` and `--no-discovery` SHALL be refused with the goal, and a thread's discovery SHALL take the coverage goal's number of targets unless the profile sets one, and SHALL also run when differences are left that no repair fixed, unless a capture had execution failures or a fix was promoted. Beside such differences only a scenario that proved something SHALL be admitted.

#### Scenario: Too little is compared
- **WHEN** a thread with `--goal character-model` measures a coverage below the goal
- **THEN** no job of the goal runs, the goal is unmet with every measure in the reason, and the thread goes on to its discovery

#### Scenario: A difference that stays
- **WHEN** a thread's goal is held and a difference is left that its repairs did not fix
- **THEN** the thread still discovers, and a scenario that only differs is not admitted

#### Scenario: Enough is compared
- **WHEN** every measure reaches its percentage
- **THEN** the thread takes its first step toward the character model, and the next thread does not measure the coverage again

### Requirement: Only comparisons with the released app count
A control SHALL count when a capture that shows it matched the released app's, an action when a case did it and the next capture of that case matched, a tab selection when the capture that shows the new page matched, and a message when the capture that shows it matched. A method of the library SHALL count when a case ran it in the instrumented app and every capture of that case matched in that run. A test character SHALL count when the build saves it like the released app, apart from generated IDs. A capture that differed in the thread's own run SHALL count when the whole case matched in the instrumented app. A case that failed or differed there SHALL run once more with the released app live, and when it fails or differs again SHALL NOT count for its methods and SHALL be named; a run that saved no character SHALL count none and give the reason.

#### Scenario: An action at the end of a case
- **WHEN** a case presses a button after its last capture
- **THEN** the action is not covered

#### Scenario: A difference that a later screen hides
- **WHEN** the capture right after an action differs and one after it matches
- **THEN** the action is not covered

#### Scenario: A character saved otherwise
- **WHEN** the build saves a test character otherwise than the released app
- **THEN** the coverage goal is not met, and `coverage.json` names the character and the first lines that differ

### Requirement: What is not covered is listed
Each measurement SHALL write `coverage.json` to the thread's folder with every measure, every control, action, message, method and character that is not covered, what is not counted with the reason and number (classes and events out of scope, unsafe actions, actions no case can do, controls without a window, messages of an action that also opens a dialog, an action's only message, ambiguous messages, methods set aside, accessors of a field), what the measures cannot see, and the cases whose methods did not count. The end-of-run report, `goal.json`, `outcome.json` and `loop.json` SHALL hold the measures.

#### Scenario: A control only a label's click reaches
- **WHEN** a handler is bound to an event that no case action raises
- **THEN** it is counted under its reason in `coverage.json`, not among the actions the goal asks for

### Requirement: The library notes which methods run
`Parity.ModelReach` SHALL change a copy of the built app so that every method the source of the library wrote out notes its first run in each process, except accessors that only read or write a field, and SHALL list those methods. It SHALL NOT change the build it was copied from, and SHALL exit with 3 when the library is missing, holds no such method or was changed before. A note that cannot be written SHALL NOT change what the app does. A case without notes SHALL NOT count, and a run in which no app noted anything SHALL be a setup error, never cases that ran nothing. Results SHALL be kept for the same source, tools, app data, settings overlay, machine environment, case and character; a later measurement SHALL run only the other cases.

#### Scenario: A case was added
- **WHEN** a thread measures the coverage after the thread before it admitted two cases and changed no source
- **THEN** only those two cases, and cases that failed or differed before, run in the instrumented app

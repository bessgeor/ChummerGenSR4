# coverage-goal Specification

## Purpose
Defines how much of the app the cases must compare with the released one before a goal that restructures the source takes a step, what counts as compared, and how what is missing is shown.

## Requirements

### Requirement: A goal can wait for a coverage goal
A goal file MAY name in `after` a coverage goal, another file of `workflow/goals/`, whose measure SHALL hold the percentage of each count to reach, the library whose methods are counted, what makes an item of each count, the exceptions and what the counts cannot see, and which SHALL say how many targets a thread's discovery takes meanwhile. What a build does before the first step SHALL stand in the goal that waits, as a comparison it must pass. A file that is missing or breaks its schema SHALL be a setup error before anything runs. While the coverage goal is not met, a thread SHALL only cover: it SHALL run the released app alone, in a copy that notes which methods it runs beside the released app itself, SHALL run no build of the source, and SHALL NOT retake, diagnose or repair a difference. Its `goal` stage SHALL measure the coverage and end with the goal unmet, before any model job; the reason SHALL give every measure, or say that the coverage goal is met. Later threads SHALL NOT measure a met goal again until its file changes. A covering thread whose captures had execution failures SHALL conclude without measuring. Until the coverage goal is met and a build was compared, `--case`, `--capture`, `--case-file`, `--threshold` and `--no-discovery` SHALL be refused with the goal, and a covering thread's discovery SHALL take the coverage goal's number of targets unless the profile sets one, SHALL run whatever its captures showed, and SHALL admit only a scenario that proved something.

#### Scenario: Too little is compared
- **WHEN** a thread with `--goal character-model` measures a coverage below the goal
- **THEN** no job of the goal runs, the goal is unmet with every measure in the reason, and the thread goes on to its discovery

#### Scenario: A difference that stays
- **WHEN** a capture of a covering thread differs between two runs of the released app
- **THEN** no job looks at the difference, and the thread measures and still discovers

#### Scenario: Enough is compared
- **WHEN** every measure reaches its percentage
- **THEN** the thread ends without a step, and the next thread builds the source and compares it, without measuring the coverage again

### Requirement: What is not covered is listed
Each measurement SHALL write `coverage.json` to the thread's folder with every measure, every control, action, message, tooltip, method, property and character that is not covered; of the controls, actions, messages and tooltips not covered, those that no case can cover before the harness learns how, by what it lacks, with their names; what the goal leaves out as an exception, with the reason, what the measures cannot see, the methods and properties that only the build has, and the cases whose methods did not count. The end-of-run report, `goal.json`, `outcome.json` and `loop.json` SHALL hold the measures.

#### Scenario: A message the discovery does not aim at
- **WHEN** a case can do an action, and its message is one the discovery never looks for
- **THEN** the message is uncovered, and `coverage.json` names it in `outOfReach` with why

#### Scenario: A message of a left out action
- **WHEN** only actions that the goal leaves out show a message
- **THEN** `coverage.json` lists it among the exceptions, under the reason of the action

#### Scenario: A control only a label's click reaches
- **WHEN** a handler is bound to an event that no case action raises
- **THEN** it is uncovered, and `coverage.json` names it in `outOfReach` under what the harness lacks for it

### Requirement: The library notes which methods run
`Parity.ModelReach` SHALL change a copy of an app so that every method the source of one of its libraries, or of its executable, wrote out notes its first run in each process, and SHALL list those methods and which of them only read or write a field. It SHALL NOT change the app it was copied from; the released app's file SHALL only be read, and SHALL exit with 3 when the library is missing, holds no such method or was changed before. A note that cannot be written SHALL NOT change what the app does. A case without notes SHALL NOT count, and a run in which no app noted anything SHALL be a setup error, never cases that ran nothing. Results SHALL be kept for the same app, source of a build, tools, app data, settings overlay, machine environment, case and character; a later measurement SHALL run only the other cases.

#### Scenario: A case was added
- **WHEN** a thread measures the coverage after the thread before it admitted two cases and changed no source
- **THEN** the thread's own captures give the methods of those two cases, and only cases that failed or differed run once more

### Requirement: Only what a person agreed to is left out
A coverage goal SHALL count everything its measures know of, also what no case can reach yet. It SHALL leave out only its exceptions, each with a reason and the items it names by a pattern or one by one. An exception that is only put off SHALL say in `until` what ends it, which `coverage.json` SHALL repeat.

#### Scenario: A menu item no case can open
- **WHEN** no case action opens a menu and no exception names its items
- **THEN** its items count as missing, and the goal is not met

#### Scenario: Something put off
- **WHEN** an exception has `until`
- **THEN** `coverage.json` lists its items with the reason and what ends it

### Requirement: Only what the released app showed twice counts
Coverage SHALL be counted on the released app alone. A capture SHALL count when the thread's run of the copy that notes its methods showed what the released app showed; a capture that differed SHALL count when the whole case matched when it ran once more with both sides live. A control SHALL count when a capture that counts shows it, an action when a case did it and the next capture of that case counts, a tab selection when the capture that shows the new page counts, the loading and showing of a window when a capture that counts shows the window, and a message, each text once, when the capture that shows it counts. A tooltip SHALL count when a case hovered its control and the next capture, which shows the tooltip, counts. The methods and properties counted SHALL be those of the library built from the source that the released app has too; accessors that only read or write a field are the properties, a measure of their own. One SHALL count when a case ran it in the copy and every capture of that case counts. A member SHALL be found in the released app by its type, name and parameters, or by its type and name when each side has exactly one such member left; any other SHALL be listed in `coverage.json` as one that only the build has. A test character SHALL count when two runs of the released app saved it alike, apart from generated IDs. A case that failed or differed again SHALL NOT count for its methods and SHALL be named; a run that saved no character SHALL count none and give the reason.

#### Scenario: An action at the end of a case
- **WHEN** a case presses a button after its last capture
- **THEN** the action is not covered

#### Scenario: A difference that a later screen hides
- **WHEN** the capture right after an action differs and one after it matches
- **THEN** the action is not covered

#### Scenario: A build that differs
- **WHEN** the source would build an app that shows a page otherwise than the released app
- **THEN** the page's controls are covered all the same, and the difference is found when the build is compared

### Requirement: The build is compared before the waiting goal starts
Once the coverage goal is met, and until a build was found like the released app, a thread with the waiting goal SHALL capture the whole suite with the build and work on its differences like any thread. Its `goal` stage SHALL then run every case and save every test character in a copy of the build that notes its methods, and SHALL end with the goal unmet, before any step, while a case fails or differs, a test character is saved otherwise, or a method or property that only the build has and no exception names was run by no matching case. A case that failed or differed there SHALL run once more with the released app live. The reason SHALL count each kind, and `compared.json` in the thread's folder SHALL name every one. When nothing is left, the stage SHALL go on in the same thread, and later threads SHALL NOT compare again until the coverage goal's file changes.

#### Scenario: A discrepancy from before
- **WHEN** a stored case shows another picture in the build than in the released app
- **THEN** the goal takes no step, and `compared.json` names the case

#### Scenario: A character saved otherwise
- **WHEN** the build saves a test character otherwise than the released app
- **THEN** the goal takes no step, and `compared.json` names the character and the first lines that differ

#### Scenario: Only a part of the cases
- **WHEN** a thread with the goal is started with `--case` before a build was compared
- **THEN** it ends with a setup error that names the option

### Requirement: A coverage goal can be worked on by itself
A thread with `--goal` and the name of a coverage goal SHALL cover as one does whose goal waits for it. Its `goal` stage SHALL end with the goal met once every measure reaches its percentage, and unmet with every measure otherwise, and SHALL take no step.

#### Scenario: All is covered
- **WHEN** a thread with `--goal coverage` finds every measure reached
- **THEN** the thread's goal is met, and no model job of the goal ran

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

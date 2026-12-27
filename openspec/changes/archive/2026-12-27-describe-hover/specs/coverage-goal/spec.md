## MODIFIED Requirements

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

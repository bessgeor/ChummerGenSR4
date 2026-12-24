## MODIFIED Requirements

### Requirement: The blink of the text cursor does not decide captures
While the text cursor of the captured window's thread is shown by the app, the capture runner SHALL paint its place in each picture black, in the pictures it compares to find an unfinished paint as well, so that a picture is the same in both halves of the cursor's blink. It SHALL NOT wait for a phase of the blink, since Windows does not tell in which half a cursor is. It SHALL find that place in the pixels of the window itself, which are not those of the screen for an app that Windows scales. It SHALL paint only the part of the cursor that is not scrolled out of view, and no cursor that the app hides. When the window is not the foreground window after the pictures, the runner SHALL activate it and take them again, and after three such attempts SHALL fail the capture action with a `window-activation:` reason. The cache key's format version SHALL change whenever this changes.

#### Scenario: Focused text box
- **WHEN** a capture shows a dialog whose text box has the focus, at any moment of the cursor's blink
- **THEN** the capture shows the text cursor, on both sides

#### Scenario: Scaled screen
- **WHEN** the screen is at 200 % and Windows scales the app
- **THEN** the cursor is painted where the picture shows it

#### Scenario: Another text box has the focus
- **WHEN** an empty text box has the focus on one side and another empty one on the other
- **THEN** the captures differ

#### Scenario: No text cursor
- **WHEN** the captured window has no text cursor
- **THEN** the capture is not delayed

### Requirement: Captures do not depend on earlier input, the time or an unfinished paint
Before each capture, after the last activation of the captured window, the capture runner SHALL hide the focus rectangles and underlined access keys of that window and of every window inside it. While it takes the capture, every visible date and time picker of the window whose time lies between the first start of the app in this case and now, give or take a minute, SHALL show 23 November 2010, 15:45; the app's own value SHALL NOT change, no event SHALL reach the app, and the picker SHALL show its own time again afterwards, also when the capture fails. A picker with another time or none, or that does not allow the fixed time, SHALL be left as it is. In the same way, every text of the rows in view of a list that is a date and time in that range SHALL show the fixed time during the capture and its own again afterwards, and every other text SHALL be left as it is. The runner SHALL then have what the app marked to be painted painted, and SHALL take pictures of the window 50 ms apart until two in a row are the same, for at most 3 seconds; only then SHALL it take the capture. When the window is not the foreground window before or after the capture, the runner SHALL activate it and repeat all this, and SHALL fail the action after three such attempts; when the pointer was moved, it SHALL fail the action. The cache key's format version SHALL change whenever any of this changes.

#### Scenario: Message box after a key press
- **WHEN** a message box opens after a key press on one side and after a click on the other
- **THEN** neither capture shows a focus rectangle or underlined access keys

#### Scenario: Dialog that starts at the current time
- **WHEN** a dialog whose date starts at the current time is captured on both sides hours apart
- **THEN** both captures show the same date and time

#### Scenario: Karma entry of this run
- **WHEN** a case adds a karma entry and the list with it is captured on both sides at different times
- **THEN** both captures show the same date and time in the new row, and the older rows show their own

#### Scenario: Wrong date
- **WHEN** a picker shows a date from before the app started
- **THEN** the capture shows that date

#### Scenario: Window that is still painting
- **WHEN** a picture is taken while the window paints
- **THEN** it is not used, and the capture shows the painted window

#### Scenario: Another program takes the foreground during the capture
- **WHEN** another window takes the foreground after the checks and before the picture is taken
- **THEN** the picture is not used

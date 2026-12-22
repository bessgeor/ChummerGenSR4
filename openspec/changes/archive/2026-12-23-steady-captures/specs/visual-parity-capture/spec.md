## ADDED Requirements

### Requirement: Captures do not depend on earlier input, the time or an unfinished paint
Before each capture, after the last activation of the captured window, the capture runner SHALL hide the focus rectangles and underlined access keys of that window and of every window inside it. While it takes the capture, every visible date and time picker of the window whose time lies between the first start of the app in this case and now, give or take a minute, SHALL show 23 November 2010, 15:45; the app's own value SHALL NOT change, no event SHALL reach the app, and the picker SHALL show its own time again afterwards, also when the capture fails. A picker with another time or none, or that does not allow the fixed time, SHALL be left as it is. The runner SHALL then have what the app marked to be painted painted, and SHALL take pictures of the window 50 ms apart until two in a row are the same, for at most 3 seconds; only then SHALL it wait for the text cursor and take the capture. When the window is not the foreground window before or after the capture, the runner SHALL activate it and repeat all this, and SHALL fail the action after three such attempts; when the pointer was moved, it SHALL fail the action. The cache key's format version SHALL change whenever any of this changes.

#### Scenario: Message box after a key press
- **WHEN** a message box opens after a key press on one side and after a click on the other
- **THEN** neither capture shows a focus rectangle or underlined access keys

#### Scenario: Dialog that starts at the current time
- **WHEN** a dialog whose date starts at the current time is captured on both sides hours apart
- **THEN** both captures show the same date and time

#### Scenario: Wrong date
- **WHEN** a picker shows a date from before the app started
- **THEN** the capture shows that date

#### Scenario: Window that is still painting
- **WHEN** a picture is taken while the window paints
- **THEN** it is not used, and the capture shows the painted window

#### Scenario: Another program takes the foreground during the capture
- **WHEN** another window takes the foreground after the checks and before the picture is taken
- **THEN** the picture is not used

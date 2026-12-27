## MODIFIED Requirements

### Requirement: Scenarios can be written ahead
While a thread of a supervised loop runs and its discovery has not started, the supervisor SHALL write its rank and scenarios ahead in the discovery thread `disc-<workflow thread>-ahead`, whose baseline is the loop's thread before, when that one discovered and neither work on an ability nor a retro is due. The limits, pause and end of the work beside the loop's threads SHALL hold for it, and a usage limit SHALL end it. It SHALL NOT build, use the desktop, or change the registry or the attempts.

A discovery thread SHALL wait while a live process writes ahead for it, and SHALL then take the finished answers when their source hash and case file are its own. It SHALL take a rank only when it ranks each of its targets, without those covered since, and select the targets with a written scenario first. A plan SHALL be validated against the thread's own contexts, and its attempt, admission and labels SHALL be recorded as for any other. What is missing SHALL be asked for as usual, and the model time of the answers SHALL count for the thread.

#### Scenario: Captures wait for the screen
- **WHEN** a thread's captures wait for hours and its scenarios were written ahead meanwhile
- **THEN** its discovery runs them right after the captures and calls no model for them

#### Scenario: The writer was killed
- **WHEN** the supervisor is killed after the rank and before the scenarios were written, and the thread's discovery starts
- **THEN** it does not wait, takes the rank and asks for the scenarios

#### Scenario: Another source
- **WHEN** the app's source differs from the one the scenarios were written for
- **THEN** none of them is used

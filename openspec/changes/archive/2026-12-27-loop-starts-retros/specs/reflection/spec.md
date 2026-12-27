## ADDED Requirements

### Requirement: The loop starts the retros that are due
While a thread of a supervised loop runs and no work on an ability is due, the supervisor SHALL start a retro of a job kind that is due by the settings, one at a time. Of several kinds that are due it SHALL take the one whose last retro is the longest ago, a kind without one first. The limits, pause and end of the work beside the loop's threads SHALL hold for it. It SHALL NOT use the checkout's files other than to read them, nor the desktop.

#### Scenario: Two kinds are due
- **WHEN** reviews had a retro yesterday, repairs never had one, and both have enough new runs
- **THEN** the retro of repairs starts, and that of reviews once it ended

#### Scenario: Little room
- **WHEN** a retro is due and more than 60% of a weekly limit is used
- **THEN** none starts

### Requirement: A retro without an answer is not repeated at once
After a retro that ended without a valid answer or ran out of time, the loop SHALL NOT start one of the same job kind for a day. A retro that a usage limit, the machine or the end of the loop cut short SHALL stay due.

#### Scenario: An invalid answer
- **WHEN** the retro of reviews gave no valid answer an hour ago
- **THEN** no retro of reviews starts, and one of another kind that is due may

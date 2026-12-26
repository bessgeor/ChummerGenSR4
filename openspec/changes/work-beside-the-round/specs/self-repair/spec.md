## ADDED Requirements

### Requirement: Abilities are worked on beside the threads
While a thread of the loop runs, the supervisor SHALL start the work on abilities, new or revised, that is due, one job at a time. It SHALL start none while less memory is free than new work needs, while the subscription has little room, while the loop is paused or asked to stop, or within an hour after work that the machine, a job, git or GitHub cut short. This work SHALL change neither the checkout's files nor its branch; a merged or newer program SHALL be taken in between two threads only. A thread SHALL NOT wait for this work to end, but for the desktop lane while it is held, and a loop that converged SHALL wait for it. While it may not run beside a thread for want of memory or room, abilities SHALL be worked on between two threads.

#### Scenario: A thread waits for the screen
- **WHEN** a person uses the PC, so that the lane is paused, and CI refused the open proposal
- **THEN** its revision is planned, written, reviewed and built meanwhile, and only its trial and window tests wait for the lane

#### Scenario: Little room
- **WHEN** more than 60% of a weekly limit is used
- **THEN** nothing starts beside the thread

### Requirement: Work beside a thread ends with the loop
A pause of the loop SHALL let no further model job, build or trial of this work start until the loop goes on. After a stop request its running step SHALL end and no further job SHALL start; when the loop ends otherwise or is interrupted, the work SHALL end at once. After any of these, or when the process was killed, the next work SHALL record it as interrupted, and a revision SHALL go on from what was committed.

#### Scenario: A killed loop
- **WHEN** the loop's console window is closed while an ability is written, and the loop is resumed
- **THEN** the try is recorded as interrupted, and the next one may start

### Requirement: Processes of a checkout share the model cap
The model jobs that all processes of a checkout run at the same time SHALL NOT exceed the profile's `modelPool`. A process that ends SHALL give its places back, also when it was killed.

#### Scenario: Two processes
- **WHEN** a thread runs `modelPool` model jobs
- **THEN** a job beside it waits until one of them ends

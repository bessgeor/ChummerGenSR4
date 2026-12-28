## MODIFIED Requirements

### Requirement: Abilities are worked on beside the threads
While a thread of the loop runs, the supervisor SHALL start the work on abilities, new or revised, that is due, one job at a time. Until the loop has ended a thread, it SHALL start from the thread that ended last in the other loops of the folder, and plan no new ability from that thread's coverage. It SHALL start none while less memory is free than new work needs, while the subscription has little room, while the loop is paused or asked to stop, or within an hour after work that the machine, a job, git or GitHub cut short. A new ability SHALL wait for a newer program of the default branch, and hold up no other work beside the threads meanwhile. This work SHALL change neither the checkout's files nor its branch; a merged or newer program SHALL be taken in between two threads only. A thread SHALL NOT wait for this work to end, but for the desktop lane while it is held, and a loop that converged SHALL wait for it. While it may not run beside a thread for want of memory or room, abilities SHALL be worked on between two threads.

#### Scenario: A thread waits for the screen
- **WHEN** a person uses the PC, so that the lane is paused, and CI refused the open proposal
- **THEN** its revision is planned, written, reviewed and built meanwhile, and only its trial and window tests wait for the lane

#### Scenario: A new loop's first thread
- **WHEN** a new loop runs its first thread, an earlier loop ended threads in the folder, and a reviewer commented on an open proposal
- **THEN** the proposal is revised meanwhile, and no new ability is planned before the thread ended

#### Scenario: The default branch is newer
- **WHEN** an ability is due, the default branch holds a newer program, and a tool is due, too
- **THEN** the tool is built beside the thread, and the ability is looked at again once the thread ended

#### Scenario: Little room
- **WHEN** more than 60% of a weekly limit is used
- **THEN** nothing starts beside the thread
